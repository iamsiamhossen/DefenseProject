using KYAUCPChapter.Core.Domain.Contests;

namespace KYAUCPChapter.Infrastructure.Judging;

public interface IJudgeProvider
{
    ProblemType ProblemType { get; }

    Task<JudgeOutcome> SubmitAsync(JudgeRequest request, CancellationToken cancellationToken);
}

public interface IRemoteJudgeProvider : IJudgeProvider
{
    Task<JudgeOutcome> CheckAsync(string remoteSubmissionRef, CancellationToken cancellationToken);
}
