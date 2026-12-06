using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record JudgeQueueView(
    DateTime ServerTime,
    bool Judge0Configured,
    int Pending,
    int Processing,
    int AwaitingRemoteVerdict,
    int Failed,
    DateTime? OldestWaitingAt,
    DateTime? LastJudgedAt);

public sealed class JudgeQueueQueries(AppDbContext db, TimeProvider timeProvider, Judge0Client? judge0 = null)
{
    public async Task<JudgeQueueView> GetAsync(CancellationToken cancellationToken)
    {
        var counts = await db.Submissions.AsNoTracking()
            .Where(s => s.Status == SubmissionStatus.Pending || s.Status == SubmissionStatus.Processing
                || s.Status == SubmissionStatus.AwaitingRemoteVerdict || s.Status == SubmissionStatus.Failed)
            .GroupBy(s => s.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(c => c.Status, c => c.Count, cancellationToken);
        var oldestWaitingAt = await db.Submissions.AsNoTracking()
            .Where(s => s.Status == SubmissionStatus.Pending || s.Status == SubmissionStatus.Processing || s.Status == SubmissionStatus.AwaitingRemoteVerdict)
            .MinAsync(s => (DateTime?)s.ReceivedAt, cancellationToken);
        var lastJudgedAt = await db.Submissions.AsNoTracking().MaxAsync(s => s.JudgedAt, cancellationToken);

        return new JudgeQueueView(
            timeProvider.GetUtcNow().UtcDateTime,
            judge0 is not null,
            counts.GetValueOrDefault(SubmissionStatus.Pending),
            counts.GetValueOrDefault(SubmissionStatus.Processing),
            counts.GetValueOrDefault(SubmissionStatus.AwaitingRemoteVerdict),
            counts.GetValueOrDefault(SubmissionStatus.Failed),
            oldestWaitingAt,
            lastJudgedAt);
    }
}
