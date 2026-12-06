using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Teams;

namespace KYAUCPChapter.Core.Domain.Clarifications;

public sealed class Clarification
{
    public const int MaxTextLength = 2000;

    private Clarification(Guid contestId, Guid? problemId)
    {
        Id = Guid.CreateVersion7();
        ContestId = contestId;
        ProblemId = problemId;
    }

    public Guid Id { get; private set; }

    public Guid ContestId { get; private set; }

    public Guid? ProblemId { get; private set; }

    public Guid? RegistrationId { get; private set; }

    public Guid? AskedByUserId { get; private set; }

    public string? Question { get; private set; }

    public DateTime? AskedAt { get; private set; }

    public ClarificationStatus Status { get; private set; }

    public ClarificationAudience? Audience { get; private set; }

    public string? Answer { get; private set; }

    public Guid? AnsweredByUserId { get; private set; }

    public DateTime? AnsweredAt { get; private set; }

    public bool IsAnnouncement => RegistrationId is null;

    public static Clarification Ask(
        Contest contest,
        Guid? problemId,
        ContestRegistration registration,
        Team? team,
        Guid askedByUserId,
        string question,
        DateTime now)
    {
        if (registration.ContestId != contest.Id)
        {
            throw new DomainException("The registration does not belong to this contest.");
        }

        if (contest.GetPhase(now) != ContestPhase.Running)
        {
            throw new DomainException("Questions can only be sent while the contest is running.");
        }

        registration.EnsureParticipant(team, askedByUserId);
        registration.EnsureActive();
        return new Clarification(contest.Id, ValidProblem(contest, problemId))
        {
            RegistrationId = registration.Id,
            AskedByUserId = askedByUserId,
            Question = ValidText(question, "Question"),
            AskedAt = now,
            Status = ClarificationStatus.Open
        };
    }

    public static Clarification Announce(Contest contest, Guid? problemId, Guid organizerUserId, string text, DateTime now)
    {
        if (contest.GetPhase(now) is not (ContestPhase.Published or ContestPhase.Running or ContestPhase.Ended))
        {
            throw new DomainException("Announcements can be posted from publication until the final standings are published.");
        }

        return new Clarification(contest.Id, ValidProblem(contest, problemId))
        {
            Status = ClarificationStatus.Answered,
            Audience = ClarificationAudience.AllParticipants,
            Answer = ValidText(text, "Announcement"),
            AnsweredByUserId = organizerUserId,
            AnsweredAt = now
        };
    }

    public void Reply(string answer, ClarificationAudience audience, Guid organizerUserId, DateTime now)
    {
        EnsureOpen();
        Answer = ValidText(answer, "Answer");
        Audience = audience;
        AnsweredByUserId = organizerUserId;
        AnsweredAt = now;
        Status = ClarificationStatus.Answered;
    }

    public void Dismiss(Guid organizerUserId, DateTime now)
    {
        EnsureOpen();
        AnsweredByUserId = organizerUserId;
        AnsweredAt = now;
        Status = ClarificationStatus.Dismissed;
    }

    private void EnsureOpen()
    {
        if (Status != ClarificationStatus.Open)
        {
            throw new DomainException(Status == ClarificationStatus.Answered
                ? "This question has already been answered."
                : "This question has already been closed.");
        }
    }

    private static Guid? ValidProblem(Contest contest, Guid? problemId)
    {
        if (problemId is { } id && !contest.Problems.Any(p => p.Id == id && p.Type == ProblemType.Internal))
        {
            throw new DomainException("Choose a problem from this contest.");
        }

        return problemId;
    }

    private static string ValidText(string text, string name)
    {
        var value = Guard.Required(text, name);
        if (value.Length > MaxTextLength)
        {
            throw new DomainException($"{name} must be at most {MaxTextLength} characters.");
        }

        return value;
    }
}
