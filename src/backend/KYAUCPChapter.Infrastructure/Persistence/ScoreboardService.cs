using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Scoring;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record ScoreboardProblem(Guid Id, string Label, string Title);

public sealed record ScoreboardRowView(int? Rank, bool IsDisqualified, string DisplayName, int SolvedCount, int TotalPenalty, bool IsMine, IReadOnlyList<ProblemResult> Problems);

public sealed record ScoreboardView(
    ContestPhase Phase,
    DateTime StartsAt,
    DateTime? FreezeAt,
    bool IsPublicBoardFrozen,
    DateTime? FinalizedAt,
    IReadOnlyList<ScoreboardProblem> Problems,
    IReadOnlyList<ScoreboardRowView> Rows);

public sealed record OrganizerScoreboardView(ScoreboardView Scoreboard, int UnresolvedSubmissions);

public sealed class ScoreboardService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<ScoreboardView?> GetPublicAsync(Guid contestId, Guid? viewerUserId, CancellationToken cancellationToken)
    {
        var contest = await LoadAsync(contestId, cancellationToken);
        if (contest is null || contest.Status == ContestStatus.Draft)
        {
            return null;
        }

        var viewerRegistrationId = viewerUserId is { } userId
            ? await db.ContestRegistrations.ForParticipant(db, contestId, userId).Select(r => (Guid?)r.Id).SingleOrDefaultAsync(cancellationToken)
            : null;
        return await BuildAsync(contest, fullView: false, viewerRegistrationId, cancellationToken);
    }

    public async Task<OrganizerScoreboardView?> GetFullAsync(Guid contestId, CancellationToken cancellationToken)
    {
        var contest = await LoadAsync(contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        var scoreboard = await BuildAsync(contest, fullView: true, null, cancellationToken);
        var unresolved = await ContestSubmissions(contestId)
            .CountAsync(s => s.Status != SubmissionStatus.Completed && s.Status != SubmissionStatus.Cancelled, cancellationToken);
        return new OrganizerScoreboardView(scoreboard, unresolved);
    }

    public async Task<Contest?> FinalizeAsync(Guid contestId, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        var entries = await EntriesAsync(contestId, cancellationToken);
        var submissions = await ScoredSubmissionsAsync(contestId, cancellationToken);
        var standings = ContestFinalizer.Finalize(contest, entries, submissions, Now());
        db.FinalStandings.AddRange(standings);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return contest;
    }

    private async Task<ScoreboardView> BuildAsync(Contest contest, bool fullView, Guid? viewerRegistrationId, CancellationToken cancellationToken)
    {
        var now = Now();
        var phase = contest.GetPhase(now);
        var freezeAt = contest.Schedule.FreezeAt;
        var problems = ScoreboardCalculator.ScoredProblems(contest).Select(p => new ScoreboardProblem(p.Id, p.Label, p.Title)).ToList();
        var publicBoardFrozen = phase is ContestPhase.Running or ContestPhase.Ended && freezeAt is { } freeze && now >= freeze;
        var view = new ScoreboardView(phase, contest.Schedule.StartsAt, freezeAt, publicBoardFrozen, contest.FinalizedAt, problems, []);
        if (phase is ContestPhase.Draft or ContestPhase.Published)
        {
            return view;
        }

        var entries = await EntriesAsync(contest.Id, cancellationToken);
        var submissions = await ScoredSubmissionsAsync(contest.Id, cancellationToken);
        var calculated = fullView || phase == ContestPhase.Finalized
            ? ScoreboardCalculator.CalculateFull(contest, entries, submissions)
            : ScoreboardCalculator.CalculatePublic(contest, entries, submissions);

        IReadOnlyList<ScoreboardRowView> rows;
        if (phase == ContestPhase.Finalized)
        {
            var cells = calculated.ToDictionary(row => row.RegistrationId, row => row.Problems);
            var standings = await db.FinalStandings.AsNoTracking()
                .Where(s => db.ContestRegistrations.Any(r => r.Id == s.RegistrationId && r.ContestId == contest.Id))
                .ToListAsync(cancellationToken);
            rows = [.. standings
                .OrderBy(s => s.Rank ?? int.MaxValue)
                .ThenByDescending(s => s.SolvedCount)
                .ThenBy(s => s.TotalPenalty)
                .ThenBy(s => s.DisplayName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(s => s.RegistrationId)
                .Select(s => new ScoreboardRowView(s.Rank, s.Rank is null, s.DisplayName, s.SolvedCount, s.TotalPenalty, s.RegistrationId == viewerRegistrationId, cells.GetValueOrDefault(s.RegistrationId, [])))];
        }
        else
        {
            rows = [.. calculated.Select(row => new ScoreboardRowView(row.Rank, row.Rank is null, row.DisplayName, row.SolvedCount, row.TotalPenalty, row.RegistrationId == viewerRegistrationId, row.Problems))];
        }

        return view with { Rows = rows };
    }

    private Task<Contest?> LoadAsync(Guid contestId, CancellationToken cancellationToken) =>
        db.Contests.AsNoTracking().Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId && !c.IsPracticeLibrary, cancellationToken);

    private async Task<List<ScoreboardEntry>> EntriesAsync(Guid contestId, CancellationToken cancellationToken) =>
        await (
                from registration in db.ContestRegistrations.AsNoTracking()
                where registration.ContestId == contestId && registration.Status != RegistrationStatus.Withdrawn
                join team in db.Teams on registration.TeamId equals team.Id into teams
                from team in teams.DefaultIfEmpty()
                join student in db.Users on registration.StudentUserId equals student.Id into students
                from student in students.DefaultIfEmpty()
                select new ScoreboardEntry(registration.Id, team != null ? team.Name : student!.FullName, registration.Status == RegistrationStatus.Disqualified))
            .ToListAsync(cancellationToken);

    private async Task<List<ScoredSubmission>> ScoredSubmissionsAsync(Guid contestId, CancellationToken cancellationToken) =>
        await ContestSubmissions(contestId)
            .Select(s => new ScoredSubmission(s.Id, s.RegistrationId!.Value, s.ProblemId, s.ReceivedAt, s.Status, s.Verdict))
            .ToListAsync(cancellationToken);

    private IQueryable<Submission> ContestSubmissions(Guid contestId) =>
        db.Submissions.AsNoTracking().Where(s => db.ContestRegistrations.Any(r => r.Id == s.RegistrationId && r.ContestId == contestId));

    private DateTime Now() => timeProvider.GetUtcNow().UtcDateTime;
}
