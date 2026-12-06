using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Core.Domain.Teams;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed class SubmissionService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<Submission?> SubmitAsync(Guid contestId, Guid problemId, Guid userId, string language, string sourceCode, CancellationToken cancellationToken)
    {
        var receivedAt = timeProvider.GetUtcNow().UtcDateTime;
        var contest = await db.Contests.Include(c => c.Problems).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        var problem = contest?.Problems.SingleOrDefault(p => p.Id == problemId && p.Type == ProblemType.Internal);
        if (contest is null || problem is null)
        {
            return null;
        }

        if (contest.IsOpenForPractice(receivedAt))
        {
            await db.EnsureStudentApprovedAsync(userId, cancellationToken);
            var practice = Submission.CreatePractice(contest, problem, userId, language, sourceCode, receivedAt);
            db.Submissions.Add(practice);
            await db.SaveChangesAsync(cancellationToken);
            return practice;
        }

        await db.EnsureAccountEnabledAsync(userId, cancellationToken);
        var registration = await db.ContestRegistrations.ForParticipant(db, contestId, userId).SingleOrDefaultAsync(cancellationToken)
            ?? throw new DomainException("You aren't registered for this contest.");
        Team? team = registration.TeamId is { } teamId
            ? await db.Teams.Include(t => t.Members).SingleAsync(t => t.Id == teamId, cancellationToken)
            : null;

        var submission = Submission.Create(contest, problem, registration, team, userId, language, sourceCode, receivedAt);
        db.Submissions.Add(submission);
        await db.SaveChangesAsync(cancellationToken);
        return submission;
    }
}
