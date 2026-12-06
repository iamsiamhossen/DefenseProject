using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.Core.Domain.Scoring;

public sealed record ScoredSubmission(Guid Id, Guid RegistrationId, Guid ProblemId, DateTime ReceivedAt, SubmissionStatus Status, Verdict? Verdict)
{
    public bool IsResolved => Status is SubmissionStatus.Completed or SubmissionStatus.Cancelled;

    public static ScoredSubmission From(Submission submission) =>
        new(submission.Id, submission.RegistrationId ?? throw new ArgumentException("Practice submissions are never scored.", nameof(submission)), submission.ProblemId, submission.ReceivedAt, submission.Status, submission.Verdict);
}
