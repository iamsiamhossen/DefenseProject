using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;

namespace KYAUCPChapter.Core.Domain.Signals;

public enum SignalKind
{
    FullscreenExit,
    ExternalPaste,
    WindowLeave,
    ContestOpened
}

public sealed class ParticipantSignal
{
    public const int MaximumPerRegistration = 2000;
    public const int MinimumWindowLeaveSeconds = 3;

    private ParticipantSignal()
    {
    }

    public Guid Id { get; private set; }

    public Guid ContestId { get; private set; }

    public Guid RegistrationId { get; private set; }

    public Guid UserId { get; private set; }

    public SignalKind Kind { get; private set; }

    public DateTime OccurredAt { get; private set; }

    public int? DurationSeconds { get; private set; }

    public bool IsOpen => Kind == SignalKind.WindowLeave && DurationSeconds is null;

    public static ParticipantSignal? Record(Contest contest, ContestRegistration registration, Guid userId, SignalKind kind, DateTime now)
    {
        if (!Enum.IsDefined(kind)
            || registration.ContestId != contest.Id
            || registration.Status != RegistrationStatus.Active
            || contest.IsPracticeLibrary
            || contest.GetPhase(now) != ContestPhase.Running)
        {
            return null;
        }

        var occurredAt = kind == SignalKind.WindowLeave ? now.AddSeconds(-MinimumWindowLeaveSeconds) : now;
        return new ParticipantSignal
        {
            Id = Guid.CreateVersion7(),
            ContestId = contest.Id,
            RegistrationId = registration.Id,
            UserId = userId,
            Kind = kind,
            OccurredAt = occurredAt < contest.Schedule.StartsAt ? contest.Schedule.StartsAt : occurredAt
        };
    }

    public bool EndWindowLeave(Contest contest, DateTime now)
    {
        if (!IsOpen || contest.Id != ContestId)
        {
            return false;
        }

        DurationSeconds = Math.Max(MinimumWindowLeaveSeconds, AwaySecondsUntil(contest, now));
        return true;
    }

    public int AwaySecondsUntil(Contest contest, DateTime now)
    {
        if (DurationSeconds is { } seconds)
        {
            return seconds;
        }

        var end = now < contest.Schedule.EndsAt ? now : contest.Schedule.EndsAt;
        return Math.Max(0, (int)Math.Floor((end - OccurredAt).TotalSeconds));
    }
}
