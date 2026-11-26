using System.Linq.Expressions;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record SubmissionView(
    Guid Id,
    Guid ProblemId,
    string ProblemLabel,
    string ProblemTitle,
    string Language,
    string LanguageName,
    string SubmittedBy,
    DateTime ReceivedAt,
    SubmissionStatus Status,
    Verdict? Verdict,
    int? ExecutionTimeMs,
    int? MemoryKb);

public sealed record SubmissionDetailView(SubmissionView Submission, string SourceCode);

public sealed class SubmissionQueries(AppDbContext db)
{
    public async Task<List<SubmissionView>> ListForParticipantAsync(Guid contestId, Guid userId, Guid? problemId, CancellationToken cancellationToken)
    {
        var rows = await Rows(contestId, userId, s => problemId == null || s.ProblemId == problemId)
            .OrderByDescending(row => row.ReceivedAt)
            .ThenByDescending(row => row.Id)
            .ToListAsync(cancellationToken);
        return [.. rows.Select(ToView)];
    }

    public async Task<SubmissionDetailView?> FindForParticipantAsync(Guid contestId, Guid userId, Guid submissionId, CancellationToken cancellationToken)
    {
        var row = await Rows(contestId, userId, s => s.Id == submissionId).SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        var sourceCode = await db.Submissions.Where(s => s.Id == submissionId).Select(s => s.SourceCode).SingleAsync(cancellationToken);
        return new SubmissionDetailView(ToView(row), sourceCode);
    }

    private IQueryable<SubmissionRow> Rows(Guid contestId, Guid userId, Expression<Func<Submission, bool>> filter) =>
        from submission in db.Submissions.AsNoTracking().Where(filter)
        join registration in db.ContestRegistrations.ForParticipant(db, contestId, userId) on submission.RegistrationId equals registration.Id
        join problem in db.Set<Problem>() on submission.ProblemId equals problem.Id
        join user in db.Users on submission.SubmittedByUserId equals user.Id
        select new SubmissionRow
        {
            Id = submission.Id,
            ProblemId = submission.ProblemId,
            ProblemLabel = problem.Label,
            ProblemTitle = problem.Title,
            Language = submission.Language,
            SubmittedBy = user.FullName,
            ReceivedAt = submission.ReceivedAt,
            Status = submission.Status,
            Verdict = submission.Verdict,
            ExecutionTimeMs = submission.ExecutionTimeMs,
            MemoryKb = submission.MemoryKb
        };

    private static SubmissionView ToView(SubmissionRow row) => new(
        row.Id,
        row.ProblemId,
        row.ProblemLabel,
        row.ProblemTitle,
        row.Language,
        SubmissionLanguage.All.SingleOrDefault(l => l.Id == row.Language)?.Name ?? row.Language,
        row.SubmittedBy,
        row.ReceivedAt,
        row.Status,
        row.Verdict,
        row.ExecutionTimeMs,
        row.MemoryKb);

    private sealed class SubmissionRow
    {
        public Guid Id { get; init; }

        public Guid ProblemId { get; init; }

        public string ProblemLabel { get; init; } = string.Empty;

        public string ProblemTitle { get; init; } = string.Empty;

        public string Language { get; init; } = string.Empty;

        public string SubmittedBy { get; init; } = string.Empty;

        public DateTime ReceivedAt { get; init; }

        public SubmissionStatus Status { get; init; }

        public Verdict? Verdict { get; init; }

        public int? ExecutionTimeMs { get; init; }

        public int? MemoryKb { get; init; }
    }
}
