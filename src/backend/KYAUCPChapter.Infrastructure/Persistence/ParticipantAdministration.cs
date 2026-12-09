using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Signals;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public enum ParticipantStatusAction
{
    Withdraw,
    Disqualify,
    Reinstate
}

public sealed record ParticipantMemberView(string FullName, string? StudentId, bool IsLeader);

public sealed record ParticipantAdminView(
    Guid RegistrationId,
    string Name,
    string? StudentId,
    Guid? TeamId,
    IReadOnlyList<ParticipantMemberView> Members,
    DateTime RegisteredAt,
    RegistrationStatus Status,
    string? StatusReason,
    DateTime? StatusChangedAt,
    string? StatusChangedBy,
    int SubmissionCount,
    int SolvedCount,
    ParticipantSignalsView Signals);

public sealed record ParticipantSignalsView(int FullscreenExits, int ExternalPastes, int WindowLeaves, int WindowAwaySeconds, bool AwayNow);

public sealed class ParticipantAdministration(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<List<ParticipantAdminView>> ListAsync(Guid contestId, string? search, CancellationToken cancellationToken)
    {
        var registrations = await (
                from registration in db.ContestRegistrations.AsNoTracking()
                where registration.ContestId == contestId
                join team in db.Teams on registration.TeamId equals team.Id into teams
                from team in teams.DefaultIfEmpty()
                join changer in db.Users on registration.StatusChangedByUserId equals changer.Id into changers
                from changer in changers.DefaultIfEmpty()
                select new
                {
                    registration.Id,
                    registration.StudentUserId,
                    registration.TeamId,
                    TeamName = team != null ? team.Name : null,
                    LeaderUserId = team != null ? (Guid?)team.LeaderUserId : null,
                    registration.RegisteredAt,
                    registration.Status,
                    registration.StatusReason,
                    registration.StatusChangedAt,
                    StatusChangedBy = changer != null ? changer.FullName : null
                })
            .ToListAsync(cancellationToken);

        var teamIds = registrations.Where(r => r.TeamId != null).Select(r => r.TeamId!.Value).ToList();
        var members = (await (
                    from member in db.TeamMembers.AsNoTracking()
                    where teamIds.Contains(member.TeamId)
                    orderby member.JoinedAt
                    select new { member.TeamId, member.UserId })
                .ToListAsync(cancellationToken))
            .ToLookup(m => m.TeamId, m => m.UserId);
        var userIds = registrations.Where(r => r.StudentUserId != null).Select(r => r.StudentUserId!.Value).Concat(members.SelectMany(m => m)).Distinct().ToList();
        var users = await db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName, u.StudentId })
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        var activity = (await (
                    from submission in db.Submissions.AsNoTracking()
                    join registration in db.ContestRegistrations.AsNoTracking() on submission.RegistrationId equals registration.Id
                    where registration.ContestId == contestId
                    select new { RegistrationId = registration.Id, submission.ProblemId, submission.Verdict })
                .ToListAsync(cancellationToken))
            .ToLookup(s => s.RegistrationId);

        var contest = await db.Contests.AsNoTracking().SingleAsync(c => c.Id == contestId, cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var signals = (await db.ParticipantSignals.AsNoTracking().Where(s => s.ContestId == contestId && s.Kind != SignalKind.ContestOpened).ToListAsync(cancellationToken))
            .ToLookup(s => s.RegistrationId);
        ParticipantSignalsView SignalsFor(Guid registrationId)
        {
            var mine = signals[registrationId].ToList();
            var leaves = mine.Where(s => s.Kind == SignalKind.WindowLeave).ToList();
            return new ParticipantSignalsView(
                mine.Count(s => s.Kind == SignalKind.FullscreenExit),
                mine.Count(s => s.Kind == SignalKind.ExternalPaste),
                leaves.Count,
                leaves.Sum(s => s.AwaySecondsUntil(contest, now)),
                leaves.Any(s => s.IsOpen) && contest.GetPhase(now) == ContestPhase.Running);
        }

        var needle = search?.Trim() ?? string.Empty;
        bool Matches(IEnumerable<Guid> people, string name) =>
            needle.Length == 0
            || name.Contains(needle, StringComparison.OrdinalIgnoreCase)
            || people.Any(id => users[id].FullName.Contains(needle, StringComparison.OrdinalIgnoreCase)
                || (users[id].StudentId?.Contains(needle, StringComparison.OrdinalIgnoreCase) ?? false));

        return [.. registrations
            .Select(r =>
            {
                var people = r.TeamId is { } teamId ? members[teamId].ToList() : [r.StudentUserId!.Value];
                var name = r.TeamName ?? users[r.StudentUserId!.Value].FullName;
                return new { Registration = r, People = people, Name = name };
            })
            .Where(p => Matches(p.People, p.Name))
            .OrderBy(p => p.Registration.RegisteredAt)
            .ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.Registration.Id)
            .Select(p => new ParticipantAdminView(
                p.Registration.Id,
                p.Name,
                p.Registration.TeamId is null ? users[p.Registration.StudentUserId!.Value].StudentId : null,
                p.Registration.TeamId,
                p.Registration.TeamId is null
                    ? []
                    : [.. p.People
                        .OrderByDescending(id => id == p.Registration.LeaderUserId)
                        .Select(id => new ParticipantMemberView(users[id].FullName, users[id].StudentId, id == p.Registration.LeaderUserId))],
                p.Registration.RegisteredAt,
                p.Registration.Status,
                p.Registration.StatusReason,
                p.Registration.StatusChangedAt,
                p.Registration.StatusChangedBy,
                activity[p.Registration.Id].Count(),
                activity[p.Registration.Id].Where(s => s.Verdict == Verdict.Accepted).Select(s => s.ProblemId).Distinct().Count(),
                SignalsFor(p.Registration.Id)))];
    }

    public async Task<bool> ChangeStatusAsync(Guid contestId, Guid registrationId, ParticipantStatusAction action, string reason, Guid organizerUserId, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        var registration = await db.ContestRegistrations.SingleOrDefaultAsync(r => r.Id == registrationId && r.ContestId == contestId, cancellationToken);
        if (contest is null || registration is null)
        {
            return false;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        switch (action)
        {
            case ParticipantStatusAction.Withdraw:
                registration.Withdraw(contest, reason, organizerUserId, now);
                break;
            case ParticipantStatusAction.Disqualify:
                registration.Disqualify(contest, reason, organizerUserId, now);
                break;
            default:
                registration.Reinstate(contest, reason, organizerUserId, now);
                break;
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }
}
