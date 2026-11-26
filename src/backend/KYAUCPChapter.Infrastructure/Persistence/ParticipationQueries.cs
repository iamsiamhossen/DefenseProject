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

public sealed record MyParticipation(ParticipationKind Kind, DateTime? RegisteredAt, MyTeamView? Team);

public sealed record RegisteredStudentView(string FullName, string? StudentId, bool IsLeader);

public sealed record RegisteredIndividualView(Guid RegistrationId, string FullName, string? StudentId, DateTime RegisteredAt);

public sealed record RegisteredTeamView(Guid RegistrationId, Guid TeamId, string Name, DateTime RegisteredAt, IReadOnlyList<RegisteredStudentView> Members);

public sealed record ContestRegistrationsView(IReadOnlyList<RegisteredIndividualView> Individuals, IReadOnlyList<RegisteredTeamView> Teams);

public sealed class ParticipationQueries(AppDbContext db)
{
    public Task<bool> IsParticipantAsync(Guid contestId, Guid userId, CancellationToken cancellationToken) =>
        db.ContestRegistrations.ForParticipant(db, contestId, userId).AnyAsync(cancellationToken);

    public async Task<MyParticipation> FindMineAsync(Guid contestId, Guid userId, CancellationToken cancellationToken)
    {
        var individual = await db.ContestRegistrations
            .AsNoTracking()
            .Where(r => r.ContestId == contestId && r.StudentUserId == userId)
            .Select(r => (DateTime?)r.RegisteredAt)
            .SingleOrDefaultAsync(cancellationToken);
        if (individual is not null)
        {
            return new MyParticipation(ParticipationKind.Individual, individual, null);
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

        var registeredAt = await db.ContestRegistrations
            .AsNoTracking()
            .Where(r => r.TeamId == team.Id)
            .Select(r => r.RegisteredAt)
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
            registeredAt,
            new MyTeamView(team.Id, team.Name, isLeader, isLeader ? team.InviteCode : null, members));
    }

    public async Task<ContestRegistrationsView> ListForOrganizerAsync(Guid contestId, CancellationToken cancellationToken)
    {
        var individuals = await (
                from registration in db.ContestRegistrations.AsNoTracking()
                join user in db.Users.AsNoTracking() on registration.StudentUserId equals user.Id
                where registration.ContestId == contestId
                orderby registration.RegisteredAt
                select new RegisteredIndividualView(registration.Id, user.FullName, user.StudentId, registration.RegisteredAt))
            .ToListAsync(cancellationToken);

        var teams = await (
                from registration in db.ContestRegistrations.AsNoTracking()
                join team in db.Teams.AsNoTracking() on registration.TeamId equals team.Id
                where registration.ContestId == contestId
                orderby registration.RegisteredAt
                select new { RegistrationId = registration.Id, TeamId = team.Id, team.Name, team.LeaderUserId, registration.RegisteredAt })
            .ToListAsync(cancellationToken);

        var teamIds = teams.Select(t => t.TeamId).ToList();
        var members = await (
                from member in db.TeamMembers.AsNoTracking()
                join user in db.Users.AsNoTracking() on member.UserId equals user.Id
                where teamIds.Contains(member.TeamId)
                orderby member.JoinedAt
                select new { member.TeamId, member.UserId, user.FullName, user.StudentId })
            .ToListAsync(cancellationToken);

        return new ContestRegistrationsView(
            individuals,
            [.. teams.Select(t => new RegisteredTeamView(
                t.RegistrationId,
                t.TeamId,
                t.Name,
                t.RegisteredAt,
                [.. members.Where(m => m.TeamId == t.TeamId).Select(m => new RegisteredStudentView(m.FullName, m.StudentId, m.UserId == t.LeaderUserId))]))]);
    }
}
