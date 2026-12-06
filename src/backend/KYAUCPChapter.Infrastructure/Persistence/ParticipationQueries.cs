using KYAUCPChapter.Core.Domain.Registrations;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public enum ParticipationKind
{
    None,
    Individual,
    Team
}

public sealed record TeamMemberView(Guid UserId, string FullName, bool IsLeader, DateTime JoinedAt);

public sealed record MyTeamView(Guid Id, string Name, bool IsLeader, string? InviteCode, IReadOnlyList<TeamMemberView> Members);

public sealed record MyParticipation(ParticipationKind Kind, DateTime? RegisteredAt, MyTeamView? Team, RegistrationStatus? Status = null, string? StatusReason = null);

public sealed class ParticipationQueries(AppDbContext db)
{
    public Task<bool> IsParticipantAsync(Guid contestId, Guid userId, CancellationToken cancellationToken) =>
        db.ContestRegistrations.ForParticipant(db, contestId, userId).AnyAsync(r => r.Status != RegistrationStatus.Withdrawn, cancellationToken);

    public async Task<MyParticipation> FindMineAsync(Guid contestId, Guid userId, CancellationToken cancellationToken)
    {
        var individual = await db.ContestRegistrations
            .AsNoTracking()
            .Where(r => r.ContestId == contestId && r.StudentUserId == userId)
            .Select(r => new { r.RegisteredAt, r.Status, r.StatusReason })
            .SingleOrDefaultAsync(cancellationToken);
        if (individual is not null)
        {
            return new MyParticipation(ParticipationKind.Individual, individual.RegisteredAt, null, individual.Status, Reason(individual.Status, individual.StatusReason));
        }

        var team = await db.Teams
            .AsNoTracking()
            .Where(t => t.ContestId == contestId && t.Members.Any(m => m.UserId == userId))
            .Select(t => new { t.Id, t.Name, t.LeaderUserId, t.InviteCode })
            .SingleOrDefaultAsync(cancellationToken);
        if (team is null)
        {
            return new MyParticipation(ParticipationKind.None, null, null);
        }

        var registration = await db.ContestRegistrations
            .AsNoTracking()
            .Where(r => r.TeamId == team.Id)
            .Select(r => new { r.RegisteredAt, r.Status, r.StatusReason })
            .SingleAsync(cancellationToken);

        var members = await (
                from member in db.TeamMembers.AsNoTracking()
                join user in db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.TeamId == team.Id
                orderby member.JoinedAt
                select new TeamMemberView(member.UserId, user.FullName, member.UserId == team.LeaderUserId, member.JoinedAt))
            .ToListAsync(cancellationToken);

        var isLeader = team.LeaderUserId == userId;
        return new MyParticipation(
            ParticipationKind.Team,
            registration.RegisteredAt,
            new MyTeamView(team.Id, team.Name, isLeader, isLeader ? team.InviteCode : null, members),
            registration.Status,
            Reason(registration.Status, registration.StatusReason));
    }

    private static string? Reason(RegistrationStatus status, string? reason) => status == RegistrationStatus.Active ? null : reason;
}
