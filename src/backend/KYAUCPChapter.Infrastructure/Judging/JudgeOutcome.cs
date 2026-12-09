using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.Infrastructure.Judging;

public abstract record JudgeOutcome
{
    private JudgeOutcome()
    {
    }

    public sealed record Judged(Verdict Verdict, int? ExecutionTimeMs, int? MemoryKb, int? FailedTestNumber = null) : JudgeOutcome;

    public sealed record AcceptedRemotely(string RemoteSubmissionRef) : JudgeOutcome;

    public sealed record StillJudging : JudgeOutcome;

    public sealed record ProviderFailure(string Reason) : JudgeOutcome;
}
