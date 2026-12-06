using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record ContestCounts(int Problems, int Participants);

public sealed class ContestQueries(AppDbContext db)
{
    public Task<List<Contest>> ListAsync(bool includeDrafts, CancellationToken cancellationToken) =>
        Visible(includeDrafts)
            .Where(c => !c.IsPracticeLibrary)
            .OrderByDescending(c => c.Schedule.StartsAt)
            .ToListAsync(cancellationToken);

    public Task<Contest?> FindAsync(Guid contestId, bool includeDrafts, CancellationToken cancellationToken) =>
        Visible(includeDrafts).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);

    public Task<int> CountProblemsAsync(Guid contestId, CancellationToken cancellationToken) =>
        db.Set<Problem>().CountAsync(p => p.ContestId == contestId, cancellationToken);

    public async Task<Dictionary<Guid, ContestCounts>> CountAsync(IReadOnlyCollection<Guid> contestIds, bool participantProblemsOnly, CancellationToken cancellationToken)
    {
        var problems = await db.Set<Problem>()
            .Where(p => contestIds.Contains(p.ContestId) && (!participantProblemsOnly || p.Type == ProblemType.Internal))
            .GroupBy(p => p.ContestId)
            .Select(g => new { ContestId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.ContestId, g => g.Count, cancellationToken);
        var participants = await db.ContestRegistrations
            .Where(r => contestIds.Contains(r.ContestId) && r.Status != RegistrationStatus.Withdrawn)
            .GroupBy(r => r.ContestId)
            .Select(g => new { ContestId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.ContestId, g => g.Count, cancellationToken);
        return contestIds.ToDictionary(id => id, id => new ContestCounts(problems.GetValueOrDefault(id), participants.GetValueOrDefault(id)));
    }

    private IQueryable<Contest> Visible(bool includeDrafts) =>
        db.Contests.AsNoTracking().Where(c => includeDrafts || c.Status != ContestStatus.Draft);
}
