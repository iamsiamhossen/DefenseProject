using System.Text;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Teams;

namespace KYAUCPChapter.Core.Domain.Submissions;

public sealed class Submission
{
    public const int MaxSourceCodeBytes = 64 * 1024;

    private Submission(Guid? registrationId, Guid problemId, Guid submittedByUserId, string language, string sourceCode, DateTime receivedAt)
    {
        Id = Guid.CreateVersion7();
        RegistrationId = registrationId;
        IsPractice = registrationId is null;
        ProblemId = problemId;
        SubmittedByUserId = submittedByUserId;
        Language = language;
        SourceCode = sourceCode;
        ReceivedAt = receivedAt;
        Status = SubmissionStatus.Pending;
    }

    public Guid Id { get; private set; }

    public Guid? RegistrationId { get; private set; }

    public bool IsPractice { get; private set; }

    public Guid ProblemId { get; private set; }

    public Guid SubmittedByUserId { get; private set; }

    public string Language { get; private set; }

    public string SourceCode { get; private set; }

    public DateTime ReceivedAt { get; private set; }

    public SubmissionStatus Status { get; private set; }

    public string? RemoteSubmissionRef { get; private set; }

    public Verdict? Verdict { get; private set; }

    public int? ExecutionTimeMs { get; private set; }

    public int? MemoryKb { get; private set; }

    public DateTime? JudgedAt { get; private set; }

    public int? FailedTestNumber { get; private set; }

    public string? FailureReason { get; private set; }

    public string? CancellationReason { get; private set; }

    public Guid? CancelledByUserId { get; private set; }

    public DateTime? CancelledAt { get; private set; }

    public bool IsResolved => Status is SubmissionStatus.Completed or SubmissionStatus.Cancelled;

    public static Submission Create(
        Contest contest,
        Problem problem,
        ContestRegistration registration,
        Team? team,
        Guid submittedByUserId,
        string language,
        string sourceCode,
        DateTime receivedAt)
    {
        if (!contest.HasProblem(problem.Id))
        {
            throw new DomainException("The problem does not belong to this contest.");
        }

        if (registration.ContestId != contest.Id)
        {
            throw new DomainException("The registration does not belong to this contest.");
        }

        if (!contest.AcceptsSubmissions(receivedAt))
        {
            throw new DomainException("Submissions are only accepted while the contest is running.");
        }

        registration.EnsureParticipant(team, submittedByUserId);
        registration.EnsureActive();
        var code = ValidSourceCode(sourceCode);
        return new Submission(registration.Id, problem.Id, submittedByUserId, ValidLanguage(language), code, receivedAt);
    }

    public static Submission CreatePractice(Contest contest, Problem problem, Guid submittedByUserId, string language, string sourceCode, DateTime receivedAt)
    {
        if (!contest.HasProblem(problem.Id))
        {
            throw new DomainException("The problem does not belong to this contest.");
        }

        if (!contest.IsOpenForPractice(receivedAt))
        {
            throw new DomainException("Submissions reopen once the contest's final standings are published.");
        }

        var code = ValidSourceCode(sourceCode);
        return new Submission(null, problem.Id, submittedByUserId, ValidLanguage(language), code, receivedAt);
    }

    private static string ValidSourceCode(string sourceCode)
    {
        if (string.IsNullOrWhiteSpace(sourceCode))
        {
            throw new DomainException("Source code is required.");
        }

        if (Encoding.UTF8.GetByteCount(sourceCode) > MaxSourceCodeBytes)
        {
            throw new DomainException("Source code must be at most 64 KB.");
        }

        return sourceCode;
    }

    private static string ValidLanguage(string language)
    {
        var languageId = Guard.Required(language, "Language");
        if (!SubmissionLanguage.IsSupported(languageId))
        {
            throw new DomainException("Choose a supported language.");
        }

        return languageId;
    }

    public void StartProcessing()
    {
        EnsureStatus(SubmissionStatus.Pending);
        Status = SubmissionStatus.Processing;
    }

    public void RecordRemoteSubmission(string remoteSubmissionRef)
    {
        EnsureStatus(SubmissionStatus.Processing);
        RemoteSubmissionRef = Guard.Required(remoteSubmissionRef, "Remote submission reference");
        Status = SubmissionStatus.AwaitingRemoteVerdict;
    }

    public void Complete(Verdict verdict, int? executionTimeMs, int? memoryKb, DateTime judgedAt, int? failedTestNumber = null)
    {
        EnsureStatus(SubmissionStatus.Processing, SubmissionStatus.AwaitingRemoteVerdict);
        if (executionTimeMs < 0 || memoryKb < 0)
        {
            throw new DomainException("Execution time and memory cannot be negative.");
        }

        if (failedTestNumber < 1)
        {
            throw new DomainException("The failed test number starts at 1.");
        }

        var ran = verdict is not Submissions.Verdict.CompilationError;
        Verdict = verdict;
        ExecutionTimeMs = ran ? executionTimeMs : null;
        MemoryKb = ran ? memoryKb : null;
        FailedTestNumber = verdict is Submissions.Verdict.Accepted or Submissions.Verdict.CompilationError ? null : failedTestNumber;
        JudgedAt = judgedAt;
        Status = SubmissionStatus.Completed;
    }

    public void Fail(string reason)
    {
        EnsureStatus(SubmissionStatus.Processing, SubmissionStatus.AwaitingRemoteVerdict);
        FailureReason = Guard.Required(reason, "Failure reason");
        Status = SubmissionStatus.Failed;
    }

    public void Rejudge(Contest contest, Problem problem, DateTime now)
    {
        if (problem.Id != ProblemId || problem.ContestId != contest.Id)
        {
            throw new DomainException("The submission does not belong to this problem.");
        }

        if (Status != SubmissionStatus.Completed)
        {
            throw new DomainException("Only judged submissions can be rejudged.");
        }

        if (problem.Type != ProblemType.Internal)
        {
            throw new DomainException("Only submissions judged by the internal judge can be rejudged.");
        }

        if (!IsPractice && contest.GetPhase(now) == ContestPhase.Finalized)
        {
            throw new DomainException("The final standings are published, so contest submissions can no longer be rejudged.");
        }

        Verdict = null;
        ExecutionTimeMs = null;
        MemoryKb = null;
        FailedTestNumber = null;
        JudgedAt = null;
        Status = SubmissionStatus.Pending;
    }

    public void Retry()
    {
        EnsureStatus(SubmissionStatus.Failed);
        FailureReason = null;
        Status = RemoteSubmissionRef is null ? SubmissionStatus.Pending : SubmissionStatus.AwaitingRemoteVerdict;
    }

    public void Cancel(string reason, Guid cancelledByUserId, DateTime cancelledAt)
    {
        if (IsResolved)
        {
            throw new DomainException($"A {Status} submission cannot be cancelled.");
        }

        CancellationReason = Guard.Required(reason, "Cancellation reason");
        CancelledByUserId = cancelledByUserId;
        CancelledAt = cancelledAt;
        Status = SubmissionStatus.Cancelled;
    }

    private void EnsureStatus(params SubmissionStatus[] allowed)
    {
        if (!allowed.Contains(Status))
        {
            throw new DomainException($"This action is not allowed for a {Status} submission.");
        }
    }
}
