using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed class SubmissionReviewService(AppDbContext db, TimeProvider timeProvider)
{
    public Task<bool> RetryAsync(Guid contestId, Guid submissionId, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, submissionId, s => s.Retry(), cancellationToken);

    public Task<bool> CancelAsync(Guid contestId, Guid submissionId, string reason, Guid organizerUserId, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, submissionId, s => s.Cancel(reason, organizerUserId, timeProvider.GetUtcNow().UtcDateTime), cancellationToken);

    public async Task<int?> RejudgeAsync(Guid contestId, Guid? submissionId, Guid? problemId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null || (problemId is { } id && contest.Problems.All(p => p.Id != id)))
        {
            return null;
        }

        var problemIds = contest.Problems.Select(p => p.Id).ToList();
        var query = db.Submissions.Where(s => problemIds.Contains(s.ProblemId));
        List<Submission> targets;
        if (submissionId is { } single)
        {
            targets = await query.Where(s => s.Id == single).ToListAsync(cancellationToken);
            if (targets.Count == 0)
            {
                return null;
            }
        }
        else
        {
            var internalProblems = contest.Problems.Where(p => p.Type == ProblemType.Internal && (problemId is null || p.Id == problemId)).Select(p => p.Id).ToList();
            var finalized = contest.GetPhase(now) == ContestPhase.Finalized;
            targets = await query
                .Where(s => internalProblems.Contains(s.ProblemId) && s.Status == SubmissionStatus.Completed && (s.IsPractice || !finalized))
                .ToListAsync(cancellationToken);
        }

        foreach (var submission in targets)
        {
            submission.Rejudge(contest, contest.Problems.Single(p => p.Id == submission.ProblemId), now);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return targets.Count;
    }

    private async Task<bool> ChangeAsync(Guid contestId, Guid submissionId, Action<Submission> change, CancellationToken cancellationToken)
    {
        var belongsToContest = await (
                from submission in db.Submissions
                join problem in db.Set<Problem>() on submission.ProblemId equals problem.Id
                where submission.Id == submissionId && problem.ContestId == contestId
                select submission.Id)
            .AnyAsync(cancellationToken);
        if (!belongsToContest)
        {
            return false;
        }

        await using var transaction = await SubmissionRowLock.BeginAsync(db, submissionId, cancellationToken);
        var locked = await db.Submissions.SingleAsync(s => s.Id == submissionId, cancellationToken);
        change(locked);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }
}
