using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record HistoryTeamView(string Name, IReadOnlyList<string> Members);

public sealed record HistoryResultView(int? Rank, int Participants, int SolvedCount, int TotalPenalty);

public sealed record ContestHistoryItem(
    Guid ContestId,
    string Title,
    ContestMode Mode,
    ContestPhase Phase,
    DateTime StartsAt,
    DateTime EndsAt,
    DateTime RegisteredAt,
    RegistrationStatus Status,
    HistoryTeamView? Team,
    HistoryResultView? Result);

public sealed class ContestHistoryQueries(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<List<ContestHistoryItem>> ListAsync(Guid userId, CancellationToken cancellationToken)
    {
        var registrations = await db.ContestRegistrations.AsNoTracking()
            .Where(r => r.StudentUserId == userId || db.TeamMembers.Any(m => m.TeamId == r.TeamId && m.UserId == userId))
            .Select(r => new { r.Id, r.ContestId, r.TeamId, r.RegisteredAt, r.Status })
            .ToListAsync(cancellationToken);
        if (registrations.Count == 0)
        {
            return [];
        }

        var contestIds = registrations.Select(r => r.ContestId).ToList();
        var contests = await db.Contests.AsNoTracking().Where(c => contestIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, cancellationToken);

        var teamIds = registrations.Where(r => r.TeamId != null).Select(r => r.TeamId!.Value).ToList();
        var teamNames = await db.Teams.AsNoTracking().Where(t => teamIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, t => t.Name, cancellationToken);
        var members = (await (
                    from member in db.TeamMembers.AsNoTracking()
                    join team in db.Teams.AsNoTracking() on member.TeamId equals team.Id
                    join user in db.Users.AsNoTracking() on member.UserId equals user.Id
                    where teamIds.Contains(member.TeamId)
                    orderby member.UserId == team.LeaderUserId descending, member.JoinedAt, user.FullName
                    select new { member.TeamId, user.FullName })
                .ToListAsync(cancellationToken))
            .ToLookup(m => m.TeamId, m => m.FullName);

        var registrationIds = registrations.Select(r => r.Id).ToList();
        var standings = await db.FinalStandings.AsNoTracking()
            .Where(s => registrationIds.Contains(s.RegistrationId))
            .ToDictionaryAsync(s => s.RegistrationId, cancellationToken);
        var participantCounts = await (
                from standing in db.FinalStandings.AsNoTracking()
                join registration in db.ContestRegistrations.AsNoTracking() on standing.RegistrationId equals registration.Id
                where contestIds.Contains(registration.ContestId) && standing.Rank != null
                group standing by registration.ContestId into contest
                select new { ContestId = contest.Key, Count = contest.Count() })
            .ToDictionaryAsync(c => c.ContestId, c => c.Count, cancellationToken);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        return [.. registrations
            .Select(r =>
            {
                var contest = contests[r.ContestId];
                var team = r.TeamId is { } teamId ? new HistoryTeamView(teamNames[teamId], [.. members[teamId]]) : null;
                var result = standings.TryGetValue(r.Id, out var standing)
                    ? new HistoryResultView(standing.Rank, participantCounts.GetValueOrDefault(r.ContestId), standing.SolvedCount, standing.TotalPenalty)
                    : null;
                return new ContestHistoryItem(contest.Id, contest.Title, contest.Mode, contest.GetPhase(now), contest.Schedule.StartsAt, contest.Schedule.EndsAt, r.RegisteredAt, r.Status, team, result);
            })
            .OrderByDescending(item => item.StartsAt)
            .ThenBy(item => item.Title, StringComparer.OrdinalIgnoreCase)];
    }
}
