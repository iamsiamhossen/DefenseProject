using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record PracticeProblem(
    Guid Id,
    Guid ContestId,
    string ContestTitle,
    string Label,
    string Title,
    int TimeLimitMs,
    int MemoryLimitKb,
    DateTime FinalizedAt,
    ProblemDifficulty? Difficulty,
    IReadOnlyList<ProblemTag> Tags,
    int AcceptedSubmissions,
    int JudgedSubmissions,
    bool? Solved,
    int? Attempts);

public sealed class PracticeQueries(AppDbContext db)
{
    public async Task<IReadOnlyList<PracticeProblem>> ListAsync(Guid? studentUserId, CancellationToken cancellationToken)
    {
        var problems = await (
                from problem in db.Set<Problem>().AsNoTracking()
                join contest in db.Contests.AsNoTracking() on problem.ContestId equals contest.Id
                where contest.Status == ContestStatus.Finalized && problem.Type == ProblemType.Internal
                orderby contest.IsPracticeLibrary descending, contest.FinalizedAt descending, contest.Id, problem.Label
                select new { problem.Id, problem.ContestId, ContestTitle = contest.Title, problem.Label, problem.Title, problem.TimeLimitMs, problem.MemoryLimitKb, contest.FinalizedAt, problem.Difficulty, problem.Tags })
            .ToListAsync(cancellationToken);

        var problemIds = problems.Select(p => p.Id).ToList();
        var acceptance = (await db.Submissions.AsNoTracking()
                .Where(s => problemIds.Contains(s.ProblemId) && s.Status == SubmissionStatus.Completed && s.Verdict != null)
                .GroupBy(s => s.ProblemId)
                .Select(g => new { ProblemId = g.Key, Judged = g.Count(), Accepted = g.Count(s => s.Verdict == Verdict.Accepted) })
                .ToListAsync(cancellationToken))
            .ToDictionary(a => a.ProblemId);

        var progress = studentUserId is { } userId
            ? (await db.Submissions.AsNoTracking()
                    .Where(s => s.SubmittedByUserId == userId && s.Status != SubmissionStatus.Cancelled)
                    .GroupBy(s => s.ProblemId)
                    .Select(g => new
                    {
                        ProblemId = g.Key,
                        Solved = g.Any(s => s.Status == SubmissionStatus.Completed && s.Verdict == Verdict.Accepted),
                        Attempts = g.Count()
                    })
                    .ToListAsync(cancellationToken))
                .ToDictionary(p => p.ProblemId)
            : null;

        return [.. problems.Select(p =>
        {
            var mine = progress?.GetValueOrDefault(p.Id);
            var judged = acceptance.GetValueOrDefault(p.Id);
            return new PracticeProblem(
                p.Id,
                p.ContestId,
                p.ContestTitle,
                p.Label,
                p.Title,
                p.TimeLimitMs!.Value,
                p.MemoryLimitKb!.Value,
                p.FinalizedAt!.Value,
                p.Difficulty,
                p.Tags,
                judged?.Accepted ?? 0,
                judged?.Judged ?? 0,
                progress is null ? null : mine?.Solved ?? false,
                progress is null ? null : mine?.Attempts ?? 0);
        })];
    }
}
