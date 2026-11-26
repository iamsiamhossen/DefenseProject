using KYAUCPChapter.Core.Domain.Contests;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record ParticipantProblemSummary(Guid Id, string Label, string Title, int TimeLimitMs, int MemoryLimitKb);

public sealed record SampleTestCase(int Position, string Input, string ExpectedOutput);

public sealed record ParticipantProblem(
    Guid Id,
    string Label,
    string Title,
    string Statement,
    int TimeLimitMs,
    int MemoryLimitKb,
    IReadOnlyList<SampleTestCase> Samples);

public sealed class ParticipantProblemQueries(AppDbContext db)
{
    public Task<List<ParticipantProblemSummary>> ListAsync(Guid contestId, CancellationToken cancellationToken) =>
        Visible(contestId)
            .OrderBy(p => p.Label)
            .Select(p => new ParticipantProblemSummary(p.Id, p.Label, p.Title, p.TimeLimitMs!.Value, p.MemoryLimitKb!.Value))
            .ToListAsync(cancellationToken);

    public async Task<ParticipantProblem?> FindAsync(Guid contestId, Guid problemId, CancellationToken cancellationToken)
    {
        var problem = await Visible(contestId)
            .Where(p => p.Id == problemId)
            .Select(p => new { p.Id, p.Label, p.Title, p.Statement, p.TimeLimitMs, p.MemoryLimitKb })
            .SingleOrDefaultAsync(cancellationToken);
        if (problem is null)
        {
            return null;
        }

        var samples = await db.Set<TestCase>()
            .AsNoTracking()
            .Where(t => t.ProblemId == problemId && t.IsSample)
            .OrderBy(t => t.Position)
            .Select(t => new SampleTestCase(t.Position, t.Input, t.ExpectedOutput))
            .ToListAsync(cancellationToken);

        return new ParticipantProblem(
            problem.Id,
            problem.Label,
            problem.Title,
            problem.Statement!,
            problem.TimeLimitMs!.Value,
            problem.MemoryLimitKb!.Value,
            samples);
    }

    private IQueryable<Problem> Visible(Guid contestId) =>
        db.Set<Problem>().AsNoTracking().Where(p => p.ContestId == contestId && p.Type == ProblemType.Internal);
}
