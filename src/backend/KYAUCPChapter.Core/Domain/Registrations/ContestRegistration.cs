using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Teams;

namespace KYAUCPChapter.Core.Domain.Registrations;

public sealed class ContestRegistration
{
    public const int MaxReasonLength = 500;

    private ContestRegistration(Guid contestId, Guid? studentUserId, Guid? teamId, DateTime registeredAt)
    {
        Id = Guid.CreateVersion7();
        ContestId = contestId;
        StudentUserId = studentUserId;
        TeamId = teamId;
        RegisteredAt = registeredAt;
    }

    public Guid Id { get; private set; }

    public Guid ContestId { get; private set; }

    public Guid? StudentUserId { get; private set; }

    public Guid? TeamId { get; private set; }

    public DateTime RegisteredAt { get; private set; }

    public RegistrationStatus Status { get; private set; } = RegistrationStatus.Active;

    public string? StatusReason { get; private set; }

    public Guid? StatusChangedByUserId { get; private set; }

    public DateTime? StatusChangedAt { get; private set; }

    public static ContestRegistration ForStudent(Contest contest, Guid studentUserId, DateTime now)
    {
        EnsureRegistrationOpen(contest, ContestMode.Individual, now);
        return new ContestRegistration(contest.Id, studentUserId, null, now);
    }

    public static ContestRegistration ForTeam(Contest contest, Team team, DateTime now)
    {
        if (team.ContestId != contest.Id)
        {
            throw new ArgumentException("The team does not belong to this contest.", nameof(team));
        }

        EnsureRegistrationOpen(contest, ContestMode.Team, now);
        return new ContestRegistration(contest.Id, null, team.Id, now);
    }

    public void EnsureCanWithdraw(Contest contest, DateTime now)
    {
        if (contest.Id != ContestId)
        {
            throw new ArgumentException("The registration does not belong to this contest.", nameof(contest));
        }

        EnsureActive();
        if (TeamId is not null)
        {
            throw new DomainException("A team registration is withdrawn by disbanding the team.");
        }

        if (!contest.IsRegistrationOpen(now))
        {
            throw new DomainException("Withdrawal is only allowed while registration is open.");
        }
    }

    public void Withdraw(Contest contest, string reason, Guid organizerUserId, DateTime now)
    {
        EnsureContest(contest);
        if (Status != RegistrationStatus.Active)
        {
            throw new DomainException("Only an active registration can be withdrawn.");
        }

        if (contest.GetPhase(now) != ContestPhase.Published)
        {
            throw new DomainException("Registrations can only be withdrawn before the contest starts. Disqualify the participant instead.");
        }

        ChangeStatus(RegistrationStatus.Withdrawn, reason, organizerUserId, now);
    }

    public void Disqualify(Contest contest, string reason, Guid organizerUserId, DateTime now)
    {
        EnsureContest(contest);
        if (Status != RegistrationStatus.Active)
        {
            throw new DomainException("Only an active registration can be disqualified.");
        }

        if (contest.GetPhase(now) is not (ContestPhase.Running or ContestPhase.Ended))
        {
            throw new DomainException("Participants can only be disqualified after the contest starts and before the final standings are published.");
        }

        ChangeStatus(RegistrationStatus.Disqualified, reason, organizerUserId, now);
    }

    public void Reinstate(Contest contest, string reason, Guid organizerUserId, DateTime now)
    {
        EnsureContest(contest);
        var phase = contest.GetPhase(now);
        var allowed = Status switch
        {
            RegistrationStatus.Withdrawn => phase == ContestPhase.Published,
            RegistrationStatus.Disqualified => phase is ContestPhase.Running or ContestPhase.Ended,
            _ => throw new DomainException("This registration is already active.")
        };
        if (!allowed)
        {
            throw new DomainException(Status == RegistrationStatus.Withdrawn
                ? "A withdrawn registration can only be reinstated before the contest starts."
                : "A disqualification can only be lifted before the final standings are published.");
        }

        ChangeStatus(RegistrationStatus.Active, reason, organizerUserId, now);
    }

    public void EnsureActive()
    {
        switch (Status)
        {
            case RegistrationStatus.Withdrawn:
                throw new DomainException("The organizers withdrew this registration.");
            case RegistrationStatus.Disqualified:
                throw new DomainException("The organizers disqualified this registration, so it can no longer compete.");
        }
    }

    private void ChangeStatus(RegistrationStatus status, string reason, Guid organizerUserId, DateTime now)
    {
        var value = Guard.Required(reason, "Reason");
        if (value.Length > MaxReasonLength)
        {
            throw new DomainException($"Reason must be at most {MaxReasonLength} characters.");
        }

        Status = status;
        StatusReason = value;
        StatusChangedByUserId = organizerUserId;
        StatusChangedAt = now;
    }

    private void EnsureContest(Contest contest)
    {
        if (contest.Id != ContestId)
        {
            throw new ArgumentException("The registration does not belong to this contest.", nameof(contest));
        }
    }

    public void EnsureParticipant(Team? team, Guid userId)
    {
        if (TeamId is null)
        {
            if (StudentUserId != userId)
            {
                throw new DomainException("The student is not registered for this contest.");
            }

            return;
        }

        if (team is null || team.Id != TeamId)
        {
            throw new ArgumentException("The registration's team is required for a team participant.", nameof(team));
        }

        if (!team.HasMember(userId))
        {
            throw new DomainException("The student is not a member of the registered team.");
        }
    }

    private static void EnsureRegistrationOpen(Contest contest, ContestMode mode, DateTime now)
    {
        if (contest.Mode != mode)
        {
            throw new DomainException($"This contest does not accept {mode} registrations.");
        }

        if (!contest.IsRegistrationOpen(now))
        {
            throw new DomainException("Registration is not open for this contest.");
        }
    }
}
