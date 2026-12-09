using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Scoring;
using KYAUCPChapter.Core.Domain.Signals;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record LiveParticipantsView(int Registered, int Active, int Disqualified);

public sealed record LiveQueueView(int Pending, int Processing, int AwaitingRemoteVerdict, int Failed, int Completed, int Cancelled, DateTime? OldestWaitingAt, DateTime? LastJudgedAt);

public sealed record LiveFirstSolveView(string Name, int Minute);

public sealed record LiveProblemView(Guid Id, string Label, string Title, int Attempts, int Judged, int Accepted, int SolvedBy, LiveFirstSolveView? FirstSolve);

public sealed record LiveBucketView(int StartMinute, int Accepted, int Other);

public sealed record LiveNotArrivedView(Guid RegistrationId, string Name, IReadOnlyList<string> Members);

public sealed record LiveOperationsView(
    ContestPhase Phase,
    DateTime ServerTime,
    DateTime StartsAt,
    DateTime EndsAt,
    DateTime? FreezeAt,
    bool IsPublicBoardFrozen,
    LiveParticipantsView Participants,
    LiveQueueView Queue,
    IReadOnlyList<LiveProblemView> Problems,
    int BucketMinutes,
    IReadOnlyList<LiveBucketView> Timeline,
    IReadOnlyList<LiveNotArrivedView> NotArrived);

public sealed class LiveOperationsQueries(AppDbContext db, TimeProvider timeProvider)
{
    public const int BucketMinutes = 10;

    public async Task<LiveOperationsView?> GetAsync(Guid contestId, CancellationToken cancellationToken)
    {
        var contest = await db.Contests.AsNoTracking().Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null || contest.Status == ContestStatus.Draft)
        {
            return null;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var phase = contest.GetPhase(now);
        var schedule = contest.Schedule;

        var registrations = await (
                from registration in db.ContestRegistrations.AsNoTracking()
                where registration.ContestId == contestId && registration.Status != RegistrationStatus.Withdrawn
                join team in db.Teams on registration.TeamId equals team.Id into teams
                from team in teams.DefaultIfEmpty()
                join student in db.Users on registration.StudentUserId equals student.Id into students
                from student in students.DefaultIfEmpty()
                select new { registration.Id, registration.Status, registration.TeamId, Name = team != null ? team.Name : student!.FullName })
            .ToDictionaryAsync(r => r.Id, cancellationToken);

        var submissions = await db.Submissions.AsNoTracking()
            .Where(s => db.ContestRegistrations.Any(r => r.Id == s.RegistrationId && r.ContestId == contestId))
            .Select(s => new { RegistrationId = s.RegistrationId!.Value, s.ProblemId, s.Status, s.Verdict, s.ReceivedAt, s.JudgedAt })
            .ToListAsync(cancellationToken);

        var waiting = submissions.Where(s => s.Status is SubmissionStatus.Pending or SubmissionStatus.Processing or SubmissionStatus.AwaitingRemoteVerdict).ToList();
        var queue = new LiveQueueView(
            submissions.Count(s => s.Status == SubmissionStatus.Pending),
            submissions.Count(s => s.Status == SubmissionStatus.Processing),
            submissions.Count(s => s.Status == SubmissionStatus.AwaitingRemoteVerdict),
            submissions.Count(s => s.Status == SubmissionStatus.Failed),
            submissions.Count(s => s.Status == SubmissionStatus.Completed),
            submissions.Count(s => s.Status == SubmissionStatus.Cancelled),
            waiting.Count == 0 ? null : waiting.Min(s => s.ReceivedAt),
            submissions.Max(s => s.JudgedAt));

        var participants = new LiveParticipantsView(
            registrations.Count,
            submissions.Where(s => registrations.ContainsKey(s.RegistrationId)).Select(s => s.RegistrationId).Distinct().Count(),
            registrations.Values.Count(r => r.Status == RegistrationStatus.Disqualified));

        int MinuteOf(DateTime at) => (int)((at - schedule.StartsAt).Ticks / TimeSpan.TicksPerMinute);
        bool IsAccepted(SubmissionStatus status, Verdict? verdict) => status == SubmissionStatus.Completed && verdict == Verdict.Accepted;

        var problems = ScoreboardCalculator.ScoredProblems(contest).Select(problem =>
        {
            var forProblem = submissions.Where(s => s.ProblemId == problem.Id && s.Status != SubmissionStatus.Cancelled).ToList();
            var accepted = forProblem.Where(s => IsAccepted(s.Status, s.Verdict)).ToList();
            var first = accepted
                .Where(s => registrations.TryGetValue(s.RegistrationId, out var r) && r.Status == RegistrationStatus.Active)
                .OrderBy(s => s.ReceivedAt)
                .FirstOrDefault();
            return new LiveProblemView(
                problem.Id,
                problem.Label,
                problem.Title,
                forProblem.Count,
                forProblem.Count(s => s.Status == SubmissionStatus.Completed),
                accepted.Count,
                accepted.Select(s => s.RegistrationId).Distinct().Count(),
                first is null ? null : new LiveFirstSolveView(registrations[first.RegistrationId].Name, MinuteOf(first.ReceivedAt)));
        }).ToList();

        var elapsed = Math.Clamp(MinuteOf(now < schedule.EndsAt ? now : schedule.EndsAt), 0, schedule.DurationMinutes);
        var bucketCount = phase is ContestPhase.Published ? 0 : Math.Max(1, (int)Math.Ceiling(Math.Max(elapsed, 1) / (double)BucketMinutes));
        var timeline = Enumerable.Range(0, bucketCount).Select(i =>
        {
            var inBucket = submissions.Where(s => Math.Clamp(MinuteOf(s.ReceivedAt), 0, schedule.DurationMinutes - 1) / BucketMinutes == i).ToList();
            var accepted = inBucket.Count(s => IsAccepted(s.Status, s.Verdict));
            return new LiveBucketView(i * BucketMinutes, accepted, inBucket.Count - accepted);
        }).ToList();

        var frozen = phase is ContestPhase.Running or ContestPhase.Ended && schedule.FreezeAt is { } freeze && now >= freeze;
        var notArrived = phase is ContestPhase.Published ? [] : await NotArrivedAsync(
            contestId,
            [.. registrations.Values.Where(r => r.Status == RegistrationStatus.Active).Select(r => (r.Id, r.TeamId, r.Name))],
            cancellationToken);
        return new LiveOperationsView(phase, now, schedule.StartsAt, schedule.EndsAt, schedule.FreezeAt, frozen, participants, queue, problems, BucketMinutes, timeline, notArrived);
    }

    private async Task<IReadOnlyList<LiveNotArrivedView>> NotArrivedAsync(Guid contestId, IReadOnlyList<(Guid Id, Guid? TeamId, string Name)> active, CancellationToken cancellationToken)
    {
        var arrived = (await db.ParticipantSignals.AsNoTracking()
                .Where(s => s.ContestId == contestId && s.Kind == SignalKind.ContestOpened)
                .Select(s => s.RegistrationId)
                .Distinct()
                .ToListAsync(cancellationToken))
            .ToHashSet();
        var missing = active.Where(r => !arrived.Contains(r.Id)).ToList();
        var teamIds = missing.Where(r => r.TeamId != null).Select(r => r.TeamId!.Value).ToList();
        var members = (await (
                    from member in db.TeamMembers.AsNoTracking()
                    where teamIds.Contains(member.TeamId)
                    join user in db.Users on member.UserId equals user.Id
                    orderby member.JoinedAt
                    select new { member.TeamId, user.FullName })
                .ToListAsync(cancellationToken))
            .ToLookup(m => m.TeamId, m => m.FullName);
        return [.. missing
            .OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
            .Select(r => new LiveNotArrivedView(r.Id, r.Name, r.TeamId is { } teamId ? [.. members[teamId]] : []))];
    }
}
