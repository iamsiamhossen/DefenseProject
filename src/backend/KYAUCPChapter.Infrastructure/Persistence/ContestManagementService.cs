using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record ContestDraft(string Title, string? Description, ContestMode Mode, ContestSchedule Schedule, string? Rules = null);

public sealed class ContestManagementService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<Contest> CreateAsync(ContestDraft draft, CancellationToken cancellationToken)
    {
        var now = UtcNow();
        var contest = Contest.Create(draft.Title, draft.Description, draft.Mode, draft.Schedule, now);
        contest.SetRules(draft.Rules, now);
        db.Contests.Add(contest);
        await db.SaveChangesAsync(cancellationToken);
        return contest;
    }

    public async Task<Contest?> UpdateAsync(Guid contestId, ContestDraft draft, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        var now = UtcNow();
        var hasRegistrations = await db.ContestRegistrations.AnyAsync(r => r.ContestId == contestId, cancellationToken);
        contest.UpdateDetails(draft.Title, draft.Description, now);
        contest.SetRules(draft.Rules, now);
        contest.ChangeMode(draft.Mode, hasRegistrations, now);
        contest.Reschedule(draft.Schedule, now);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return contest;
    }

    public async Task<Contest?> PublishAsync(Guid contestId, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests
            .Include(c => c.Problems)
            .ThenInclude(p => p.TestCases)
            .SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        contest.Publish(UtcNow());

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return contest;
    }

    public async Task<Contest?> UnpublishAsync(Guid contestId, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        contest.Unpublish(UtcNow());

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return contest;
    }

    public async Task<bool> DeleteAsync(Guid contestId, CancellationToken cancellationToken)
    {
        await using var transaction = await ContestRowLock.BeginAsync(db, contestId, cancellationToken);
        var contest = await db.Contests.Include(c => c.Problems).ThenInclude(p => p.TestCases).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (contest is null)
        {
            return false;
        }

        contest.EnsureCanBeDeleted();
        var problemIds = contest.Problems.Select(p => p.Id).ToList();
        if (await db.ContestRegistrations.AnyAsync(r => r.ContestId == contestId, cancellationToken)
            || await db.Teams.AnyAsync(t => t.ContestId == contestId, cancellationToken)
            || await db.Submissions.AnyAsync(s => problemIds.Contains(s.ProblemId), cancellationToken))
        {
            throw new DomainException("This contest has registrations or submissions, so it can't be deleted.");
        }

        db.Contests.Remove(contest);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    private DateTime UtcNow() => timeProvider.GetUtcNow().UtcDateTime;
}
