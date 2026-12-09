using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record SubmissionView(
    Guid Id,
    Guid ProblemId,
    string ProblemLabel,
    string ProblemTitle,
    string Language,
    string LanguageName,
    string SubmittedBy,
    DateTime ReceivedAt,
    SubmissionStatus Status,
    Verdict? Verdict,
    int? ExecutionTimeMs,
    int? MemoryKb,
    bool IsPractice);

public sealed record SubmissionDetailView(SubmissionView Submission, string? SourceCode);

public sealed record OrganizerSubmissionView(SubmissionView Submission, string Participant, string? FailureReason, string? CancellationReason, int? FailedTestNumber);

public sealed record OrganizerSubmissionDetailView(SubmissionView Submission, string Participant, string? FailureReason, string? CancellationReason, int? FailedTestNumber, string SourceCode);

public sealed record MonitorSubmissionView(Guid ContestId, string ContestTitle, SubmissionView Submission, string Participant, string? FailureReason, int? FailedTestNumber);

public sealed class SubmissionQueries(AppDbContext db)
{
    public async Task<List<SubmissionView>> ListForParticipantAsync(Guid contestId, Guid userId, Guid? problemId, CancellationToken cancellationToken)
    {
        var mine = await MineAsync(contestId, userId, cancellationToken);
        var rows = await Rows(mine.Where(s => problemId == null || s.ProblemId == problemId))
            .OrderByDescending(row => row.ReceivedAt)
            .ThenByDescending(row => row.Id)
            .ToListAsync(cancellationToken);
        return [.. rows.Select(ToView)];
    }

    public async Task<SubmissionDetailView?> FindForParticipantAsync(Guid contestId, Guid userId, Guid submissionId, bool includeSourceCode, CancellationToken cancellationToken)
    {
        var mine = await MineAsync(contestId, userId, cancellationToken);
        var row = await Rows(mine.Where(s => s.Id == submissionId)).SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var sourceCode = includeSourceCode
            ? await db.Submissions.Where(s => s.Id == submissionId).Select(s => s.SourceCode).SingleAsync(cancellationToken)
            : null;
        return new SubmissionDetailView(ToView(row), sourceCode);
    }

    public async Task<List<OrganizerSubmissionView>> ListForOrganizerAsync(Guid contestId, SubmissionStatus? status, CancellationToken cancellationToken)
    {
        var rows = await Rows(InContest(contestId).Where(s => status == null || s.Status == status))
            .OrderByDescending(row => row.ReceivedAt)
            .ThenByDescending(row => row.Id)
            .ToListAsync(cancellationToken);
        var participants = await ParticipantNamesAsync(db.ContestRegistrations.Where(r => r.ContestId == contestId), cancellationToken);
        return [.. rows.Select(row => new OrganizerSubmissionView(
            ToView(row),
            ParticipantOf(row, participants),
            row.FailureReason,
            row.CancellationReason,
            row.FailedTestNumber))];
    }

    public async Task<OrganizerSubmissionDetailView?> FindForOrganizerAsync(Guid contestId, Guid submissionId, CancellationToken cancellationToken)
    {
        var row = await Rows(InContest(contestId).Where(s => s.Id == submissionId)).SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var participants = await ParticipantNamesAsync(db.ContestRegistrations.Where(r => r.Id == row.RegistrationId), cancellationToken);
        var sourceCode = await db.Submissions.Where(s => s.Id == submissionId).Select(s => s.SourceCode).SingleAsync(cancellationToken);
        return new OrganizerSubmissionDetailView(ToView(row), ParticipantOf(row, participants), row.FailureReason, row.CancellationReason, row.FailedTestNumber, sourceCode);
    }

    public async Task<List<MonitorSubmissionView>> ListRecentAsync(SubmissionStatus? status, int limit, CancellationToken cancellationToken)
    {
        var rows = await Rows(db.Submissions.AsNoTracking().Where(s => status == null || s.Status == status))
            .OrderByDescending(row => row.ReceivedAt)
            .ThenByDescending(row => row.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
        var problemIds = rows.Select(row => row.ProblemId).Distinct().ToList();
        var contests = await (
                from problem in db.Set<Problem>().AsNoTracking()
                where problemIds.Contains(problem.Id)
                join contest in db.Contests on problem.ContestId equals contest.Id
                select new { ProblemId = problem.Id, ContestId = contest.Id, contest.Title })
            .ToDictionaryAsync(c => c.ProblemId, cancellationToken);
        var registrationIds = rows.Where(row => row.RegistrationId != null).Select(row => row.RegistrationId!.Value).Distinct().ToList();
        var participants = await ParticipantNamesAsync(db.ContestRegistrations.Where(r => registrationIds.Contains(r.Id)), cancellationToken);
        return [.. rows.Select(row => new MonitorSubmissionView(
            contests[row.ProblemId].ContestId,
            contests[row.ProblemId].Title,
            ToView(row),
            ParticipantOf(row, participants),
            row.FailureReason,
            row.FailedTestNumber))];
    }

    private Task<Dictionary<Guid, string>> ParticipantNamesAsync(IQueryable<ContestRegistration> registrations, CancellationToken cancellationToken) =>
        (
            from registration in registrations.AsNoTracking()
            join team in db.Teams on registration.TeamId equals team.Id into teams
            from team in teams.DefaultIfEmpty()
            join student in db.Users on registration.StudentUserId equals student.Id into students
            from student in students.DefaultIfEmpty()
            select new { registration.Id, Name = team != null ? team.Name : student!.FullName })
        .ToDictionaryAsync(p => p.Id, p => p.Name, cancellationToken);

    private static string ParticipantOf(SubmissionRow row, Dictionary<Guid, string> participants) =>
        row.RegistrationId is { } registrationId ? participants[registrationId] : row.SubmittedBy;

    private async Task<IQueryable<Submission>> MineAsync(Guid contestId, Guid userId, CancellationToken cancellationToken)
    {
        var registrationId = await db.ContestRegistrations.ForParticipant(db, contestId, userId).Select(r => (Guid?)r.Id).SingleOrDefaultAsync(cancellationToken);
        return InContest(contestId).Where(s => (registrationId != null && s.RegistrationId == registrationId) || (s.IsPractice && s.SubmittedByUserId == userId));
    }

    private IQueryable<Submission> InContest(Guid contestId) =>
        db.Submissions.AsNoTracking().Where(s => db.Set<Problem>().Any(p => p.Id == s.ProblemId && p.ContestId == contestId));

    private IQueryable<SubmissionRow> Rows(IQueryable<Submission> submissions) =>
        from submission in submissions
        join problem in db.Set<Problem>() on submission.ProblemId equals problem.Id
        join user in db.Users on submission.SubmittedByUserId equals user.Id
        select new SubmissionRow
        {
            Id = submission.Id,
            RegistrationId = submission.RegistrationId,
            IsPractice = submission.IsPractice,
            ProblemId = submission.ProblemId,
            ProblemLabel = problem.Label,
            ProblemTitle = problem.Title,
            Language = submission.Language,
            SubmittedBy = user.FullName,
            ReceivedAt = submission.ReceivedAt,
            Status = submission.Status,
            Verdict = submission.Verdict,
            ExecutionTimeMs = submission.ExecutionTimeMs,
            MemoryKb = submission.MemoryKb,
            FailureReason = submission.FailureReason,
            CancellationReason = submission.CancellationReason,
            FailedTestNumber = submission.FailedTestNumber
        };

    private static SubmissionView ToView(SubmissionRow row) => new(
        row.Id,
        row.ProblemId,
        row.ProblemLabel,
        row.ProblemTitle,
        row.Language,
        SubmissionLanguage.All.SingleOrDefault(l => l.Id == row.Language)?.Name ?? row.Language,
        row.SubmittedBy,
        row.ReceivedAt,
        row.Status,
        row.Verdict,
        row.ExecutionTimeMs,
        row.MemoryKb,
        row.IsPractice);

    private sealed class SubmissionRow
    {
        public Guid Id { get; init; }

        public Guid? RegistrationId { get; init; }

        public bool IsPractice { get; init; }

        public Guid ProblemId { get; init; }

        public string ProblemLabel { get; init; } = string.Empty;

        public string ProblemTitle { get; init; } = string.Empty;

        public string Language { get; init; } = string.Empty;

        public string SubmittedBy { get; init; } = string.Empty;

        public DateTime ReceivedAt { get; init; }

        public SubmissionStatus Status { get; init; }

        public Verdict? Verdict { get; init; }

        public int? ExecutionTimeMs { get; init; }

        public int? MemoryKb { get; init; }

        public string? FailureReason { get; init; }

        public string? CancellationReason { get; init; }

        public int? FailedTestNumber { get; init; }
    }
}
