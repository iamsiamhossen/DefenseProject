using KYAUCPChapter.Core.Domain.Contests;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record LeaderboardRow(int Rank, string Name, int Contests, int SolvedCount, int TotalPenalty, bool IsMine);

public sealed record LeaderboardView(int FinalizedContests, IReadOnlyList<LeaderboardRow> Rows);

public sealed class LeaderboardQueries(AppDbContext db)
{
    public async Task<LeaderboardView> GetAsync(Guid? viewerUserId, CancellationToken cancellationToken)
    {
        var results = await (
                from standing in db.FinalStandings.AsNoTracking()
                join registration in db.ContestRegistrations.AsNoTracking() on standing.RegistrationId equals registration.Id
                join contest in db.Contests.AsNoTracking() on registration.ContestId equals contest.Id
                where contest.Status == ContestStatus.Finalized && standing.Rank != null
                select new { registration.ContestId, registration.StudentUserId, registration.TeamId, standing.SolvedCount, standing.TotalPenalty })
            .ToListAsync(cancellationToken);

        var teamIds = results.Where(r => r.TeamId != null).Select(r => r.TeamId!.Value).Distinct().ToList();
        var members = (await db.TeamMembers.AsNoTracking()
                .Where(m => teamIds.Contains(m.TeamId))
                .Select(m => new { m.TeamId, m.UserId })
                .ToListAsync(cancellationToken))
            .ToLookup(m => m.TeamId, m => m.UserId);

        var perStudent = results
            .SelectMany(r => (r.TeamId is { } teamId ? members[teamId] : [r.StudentUserId!.Value]).Select(userId => new { UserId = userId, r.ContestId, r.SolvedCount, r.TotalPenalty }))
            .GroupBy(r => r.UserId)
            .Select(g => new { UserId = g.Key, Contests = g.Select(r => r.ContestId).Distinct().Count(), Solved = g.Sum(r => r.SolvedCount), Penalty = g.Sum(r => r.TotalPenalty) })
            .ToList();

        var userIds = perStudent.Select(s => s.UserId).ToList();
        var names = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);

        var ordered = perStudent
            .OrderByDescending(s => s.Solved)
            .ThenBy(s => s.Penalty)
            .ThenBy(s => names[s.UserId], StringComparer.OrdinalIgnoreCase)
            .ToList();
        var rows = new List<LeaderboardRow>(ordered.Count);
        for (var i = 0; i < ordered.Count; i++)
        {
            var student = ordered[i];
            var tied = i > 0 && student.Solved == ordered[i - 1].Solved && student.Penalty == ordered[i - 1].Penalty;
            rows.Add(new LeaderboardRow(tied ? rows[i - 1].Rank : i + 1, names[student.UserId], student.Contests, student.Solved, student.Penalty, student.UserId == viewerUserId));
        }

        return new LeaderboardView(results.Select(r => r.ContestId).Distinct().Count(), rows);
    }
}
