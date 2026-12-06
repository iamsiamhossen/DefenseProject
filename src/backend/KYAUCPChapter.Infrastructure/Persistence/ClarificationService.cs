using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Clarifications;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Teams;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed class ClarificationService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<Clarification?> AskAsync(Guid contestId, Guid userId, Guid? problemId, string question, CancellationToken cancellationToken)
    {
        var contest = await LoadContestAsync(contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        await db.EnsureAccountEnabledAsync(userId, cancellationToken);
        var registration = await db.ContestRegistrations.ForParticipant(db, contestId, userId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new DomainException("You aren't registered for this contest.");
        Team? team = registration.TeamId is { } teamId
            ? await db.Teams.Include(t => t.Members).SingleAsync(t => t.Id == teamId, cancellationToken)
            : null;

        var clarification = Clarification.Ask(contest, problemId, registration, team, userId, question, Now());
        db.Clarifications.Add(clarification);
        await db.SaveChangesAsync(cancellationToken);
        return clarification;
    }

    public async Task<Clarification?> AnnounceAsync(Guid contestId, Guid organizerUserId, Guid? problemId, string text, CancellationToken cancellationToken)
    {
        var contest = await LoadContestAsync(contestId, cancellationToken);
        if (contest is null)
        {
            return null;
        }

        var announcement = Clarification.Announce(contest, problemId, organizerUserId, text, Now());
        db.Clarifications.Add(announcement);
        await db.SaveChangesAsync(cancellationToken);
        return announcement;
    }

    public Task<bool> ReplyAsync(Guid contestId, Guid clarificationId, string answer, ClarificationAudience audience, Guid organizerUserId, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, clarificationId, c => c.Reply(answer, audience, organizerUserId, Now()), cancellationToken);

    public Task<bool> DismissAsync(Guid contestId, Guid clarificationId, Guid organizerUserId, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, clarificationId, c => c.Dismiss(organizerUserId, Now()), cancellationToken);

    private async Task<bool> ChangeAsync(Guid contestId, Guid clarificationId, Action<Clarification> change, CancellationToken cancellationToken)
    {
        if (!await db.Clarifications.AnyAsync(c => c.Id == clarificationId && c.ContestId == contestId, cancellationToken))
        {
            return false;
        }

        await using var transaction = await ClarificationRowLock.BeginAsync(db, clarificationId, cancellationToken);
        var locked = await db.Clarifications.SingleAsync(c => c.Id == clarificationId, cancellationToken);
        change(locked);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    private Task<Contest?> LoadContestAsync(Guid contestId, CancellationToken cancellationToken) =>
        db.Contests.Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId && c.Status != ContestStatus.Draft, cancellationToken);

    private DateTime Now() => timeProvider.GetUtcNow().UtcDateTime;
}
