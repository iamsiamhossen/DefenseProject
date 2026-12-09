using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging;

public sealed class SubmissionProcessor(
    AppDbContext db,
    IEnumerable<IJudgeProvider> providers,
    RemoteVerdictWaits waits,
    IOptions<JudgingOptions> options,
    TimeProvider timeProvider,
    ILogger<SubmissionProcessor> logger)
{
    public const string InterruptedReason = "Judging was interrupted before a result was recorded. Review the submission, then retry or cancel it.";

    private readonly IReadOnlyList<IJudgeProvider> _providers = [.. providers];

    public async Task<int> FailInterruptedAsync(CancellationToken cancellationToken)
    {
        var interrupted = await db.Submissions
            .Where(s => s.Status == SubmissionStatus.Processing)
            .Select(s => s.Id)
            .ToListAsync(cancellationToken);
        var failed = 0;
        foreach (var id in interrupted)
        {
            if (await UpdateAsync(id, SubmissionStatus.Processing, s => s.Fail(InterruptedReason), cancellationToken) is not null)
            {
                logger.LogWarning("Submission {SubmissionId} was left processing by an earlier run and is now failed for review", id);
                failed++;
            }
        }

        return failed;
    }

    public async Task<bool> JudgeNextAsync(CancellationToken cancellationToken)
    {
        var types = _providers.Select(p => p.ProblemType).ToList();
        if (types.Count == 0)
        {
            return false;
        }

        var nextId = await (
                from submission in db.Submissions
                join problem in db.Set<Problem>() on submission.ProblemId equals problem.Id
                where submission.Status == SubmissionStatus.Pending && types.Contains(problem.Type)
                orderby submission.ReceivedAt, submission.Id
                select (Guid?)submission.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (nextId is not { } id)
        {
            return false;
        }

        var claimed = await UpdateAsync(id, SubmissionStatus.Pending, s => s.StartProcessing(), cancellationToken);
        if (claimed is null)
        {
            return true;
        }

        var problemToJudge = await db.Set<Problem>()
            .AsNoTracking()
            .Include(p => p.TestCases)
            .SingleAsync(p => p.Id == claimed.ProblemId, cancellationToken);
        var provider = _providers.First(p => p.ProblemType == problemToJudge.Type);
        logger.LogInformation("Judging submission {SubmissionId} with the {ProblemType} judge", id, problemToJudge.Type);

        JudgeOutcome outcome;
        try
        {
            outcome = await provider.SubmitAsync(new JudgeRequest(id, claimed.Language, claimed.SourceCode, problemToJudge), cancellationToken);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(exception, "The {ProblemType} judge failed for submission {SubmissionId}", problemToJudge.Type, id);
            outcome = new JudgeOutcome.ProviderFailure($"The judge failed unexpectedly: {exception.Message}");
        }

        await RecordAsync(id, SubmissionStatus.Processing, outcome);
        return true;
    }

    public async Task CheckRemoteVerdictsAsync(CancellationToken cancellationToken)
    {
        var remoteProviders = _providers.OfType<IRemoteJudgeProvider>().ToDictionary(p => p.ProblemType);
        var types = remoteProviders.Keys.ToList();
        if (types.Count == 0)
        {
            return;
        }

        var awaiting = await (
                from submission in db.Submissions
                join problem in db.Set<Problem>() on submission.ProblemId equals problem.Id
                where submission.Status == SubmissionStatus.AwaitingRemoteVerdict && types.Contains(problem.Type)
                orderby submission.ReceivedAt, submission.Id
                select new { submission.Id, submission.RemoteSubmissionRef, problem.Type })
            .ToListAsync(cancellationToken);
        waits.KeepOnly(awaiting.Select(a => a.Id).ToHashSet());

        foreach (var submission in awaiting)
        {
            var waitingSince = waits.FirstCheckedAt(submission.Id, Now());
            JudgeOutcome outcome;
            try
            {
                outcome = await remoteProviders[submission.Type].CheckAsync(submission.RemoteSubmissionRef!, cancellationToken);
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                logger.LogWarning(exception, "Checking the remote verdict of submission {SubmissionId} failed; the next check retries", submission.Id);
                outcome = new JudgeOutcome.StillJudging();
            }

            if (outcome is JudgeOutcome.StillJudging)
            {
                var timeout = options.Value.RemoteVerdictTimeout;
                if (Now() - waitingSince < timeout)
                {
                    continue;
                }

                outcome = new JudgeOutcome.ProviderFailure($"No remote verdict arrived within {timeout.TotalMinutes:0.#} minutes.");
            }

            waits.Forget(submission.Id);
            await RecordAsync(submission.Id, SubmissionStatus.AwaitingRemoteVerdict, outcome);
        }
    }

    private async Task RecordAsync(Guid id, SubmissionStatus expected, JudgeOutcome outcome)
    {
        var updated = await UpdateAsync(id, expected, s => Apply(s, outcome), CancellationToken.None);
        if (updated is null)
        {
            logger.LogInformation("Submission {SubmissionId} changed while it was being judged; the judge result was discarded", id);
        }
        else if (updated.Status == SubmissionStatus.Failed)
        {
            logger.LogWarning("Submission {SubmissionId} failed: {FailureReason}", id, updated.FailureReason);
        }
        else
        {
            logger.LogInformation("Submission {SubmissionId} is now {Status}", id, updated.Status);
        }
    }

    private void Apply(Submission submission, JudgeOutcome outcome)
    {
        switch (outcome)
        {
            case JudgeOutcome.Judged judged:
                submission.Complete(judged.Verdict, judged.ExecutionTimeMs, judged.MemoryKb, Now(), judged.FailedTestNumber);
                break;
            case JudgeOutcome.AcceptedRemotely remote
                when submission.Status == SubmissionStatus.Processing
                    && !string.IsNullOrWhiteSpace(remote.RemoteSubmissionRef)
                    && remote.RemoteSubmissionRef.Length <= FieldLengths.RemoteSubmissionRef:
                submission.RecordRemoteSubmission(remote.RemoteSubmissionRef);
                break;
            case JudgeOutcome.ProviderFailure failure:
                submission.Fail(Truncate(failure.Reason));
                break;
            default:
                submission.Fail($"The judge returned an unexpected response ({outcome.GetType().Name}).");
                break;
        }
    }

    private async Task<Submission?> UpdateAsync(Guid id, SubmissionStatus expected, Action<Submission> change, CancellationToken cancellationToken)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await SubmissionRowLock.BeginAsync(db, id, cancellationToken);
        var submission = await db.Submissions.SingleAsync(s => s.Id == id, cancellationToken);
        if (submission.Status != expected)
        {
            return null;
        }

        change(submission);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return submission;
    }

    private static string Truncate(string reason) =>
        reason.Length <= FieldLengths.FailureReason ? reason : reason[..FieldLengths.FailureReason];

    private DateTime Now() => timeProvider.GetUtcNow().UtcDateTime;
}
