using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Teams;
using Microsoft.EntityFrameworkCore;
using MySql.Data.MySqlClient;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed class ContestParticipationService(AppDbContext db, TimeProvider timeProvider)
{
    private const int DuplicateEntryErrorNumber = 1062;

    public Task<ContestRegistration> RegisterStudentAsync(Guid contestId, Guid studentUserId, CancellationToken cancellationToken) =>
        InLockedContestAsync(contestId, async (contest, now) =>
        {
            await db.EnsureStudentApprovedAsync(studentUserId, cancellationToken);
            await EnsureNotParticipatingAsync(contestId, studentUserId, cancellationToken);
            var registration = ContestRegistration.ForStudent(contest, studentUserId, now);
            db.ContestRegistrations.Add(registration);
            return registration;
        }, cancellationToken);

    public Task<ContestRegistration> WithdrawAsync(Guid contestId, Guid studentUserId, CancellationToken cancellationToken) =>
        InLockedContestAsync(contestId, async (contest, now) =>
        {
            var registration = await db.ContestRegistrations.SingleOrDefaultAsync(r => r.ContestId == contestId && r.StudentUserId == studentUserId, cancellationToken)
                ?? throw new DomainException("You aren't registered individually for this contest.");
            registration.EnsureCanWithdraw(contest, now);
            db.ContestRegistrations.Remove(registration);
            return registration;
        }, cancellationToken);

    public Task<Team> CreateTeamAsync(Guid contestId, string name, Guid leaderUserId, CancellationToken cancellationToken) =>
        InLockedContestAsync(contestId, async (contest, now) =>
        {
            await db.EnsureStudentApprovedAsync(leaderUserId, cancellationToken);
            await EnsureNotParticipatingAsync(contestId, leaderUserId, cancellationToken);
            var team = Team.Create(contest, name, leaderUserId, now);
            if (await db.Teams.AnyAsync(t => t.ContestId == contestId && t.NormalizedName == team.NormalizedName, cancellationToken))
            {
                throw new DomainException($"Team name '{team.Name}' is already used in this contest.");
            }

            db.Teams.Add(team);
            db.ContestRegistrations.Add(ContestRegistration.ForTeam(contest, team, now));
            return team;
        }, cancellationToken);

    public Task<Team> JoinTeamAsync(Guid contestId, string inviteCode, Guid userId, CancellationToken cancellationToken)
    {
        var code = NormalizeInviteCode(inviteCode);
        return InLockedContestAsync(contestId, async (contest, now) =>
        {
            var team = await db.Teams.Include(t => t.Members).SingleOrDefaultAsync(t => t.ContestId == contestId && t.InviteCode == code, cancellationToken)
                ?? throw new DomainException("The invitation code is not valid for this contest.");
            await db.EnsureStudentApprovedAsync(userId, cancellationToken);
            await EnsureNotParticipatingAsync(contestId, userId, cancellationToken);
            await EnsureTeamActiveAsync(team.Id, cancellationToken);
            team.Join(contest, userId, now);
            return team;
        }, cancellationToken);
    }

    public Task<Team> LeaveTeamAsync(Guid contestId, Guid userId, CancellationToken cancellationToken) =>
        InLockedTeamAsync(contestId, userId, (contest, team, now) => team.Leave(contest, userId, now), cancellationToken);

    public Task<Team> RemoveMemberAsync(Guid contestId, Guid leaderUserId, Guid memberUserId, CancellationToken cancellationToken) =>
        InLockedTeamAsync(contestId, leaderUserId, (contest, team, now) => team.RemoveMember(contest, leaderUserId, memberUserId, now), cancellationToken);

    public Task<Team> TransferLeadershipAsync(Guid contestId, Guid leaderUserId, Guid newLeaderUserId, CancellationToken cancellationToken) =>
        InLockedTeamAsync(contestId, leaderUserId, (contest, team, now) => team.TransferLeadership(contest, leaderUserId, newLeaderUserId, now), cancellationToken);

    public Task<Team> DisbandTeamAsync(Guid contestId, Guid leaderUserId, CancellationToken cancellationToken) =>
        InLockedTeamAsync(contestId, leaderUserId, (contest, team, now) =>
        {
            team.EnsureCanBeDisbandedBy(contest, leaderUserId, now);
            db.Teams.Remove(team);
        }, cancellationToken);

    private static string NormalizeInviteCode(string inviteCode) =>
        string.IsNullOrWhiteSpace(inviteCode)
            ? throw new DomainException("The invitation code is not valid for this contest.")
            : inviteCode.Trim().ToUpperInvariant();

    private Task<Team> InLockedTeamAsync(Guid contestId, Guid memberUserId, Action<Contest, Team, DateTime> change, CancellationToken cancellationToken) =>
        InLockedContestAsync(contestId, async (contest, now) =>
        {
            var team = await db.Teams
                .Include(t => t.Members)
                .SingleOrDefaultAsync(t => t.ContestId == contestId && t.Members.Any(m => m.UserId == memberUserId), cancellationToken)
                ?? throw new DomainException("You aren't a member of a team in this contest.");
            await EnsureTeamActiveAsync(team.Id, cancellationToken);
            change(contest, team, now);
            return team;
        }, cancellationToken);

    private async Task<T> InLockedContestAsync<T>(Guid contestId, Func<Contest, DateTime, Task<T>> action, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken)
            ?? throw new DomainException("Contest was not found.");

        var result = await action(contest, timeProvider.GetUtcNow().UtcDateTime);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is MySqlException { Number: DuplicateEntryErrorNumber })
        {
            throw new DomainException("The student already participates in this contest, or the team name is already used.");
        }

        await transaction.CommitAsync(cancellationToken);
        return result;
    }

    private async Task EnsureTeamActiveAsync(Guid teamId, CancellationToken cancellationToken)
    {
        var registration = await db.ContestRegistrations.SingleOrDefaultAsync(r => r.TeamId == teamId, cancellationToken);
        registration?.EnsureActive();
    }

    private async Task EnsureNotParticipatingAsync(Guid contestId, Guid userId, CancellationToken cancellationToken)
    {
        var participates =
            await db.ContestRegistrations.AnyAsync(r => r.ContestId == contestId && r.StudentUserId == userId, cancellationToken)
            || await db.TeamMembers.AnyAsync(m => m.ContestId == contestId && m.UserId == userId, cancellationToken);

        if (participates)
        {
            throw new DomainException("The student already participates in this contest.");
        }
    }
}
