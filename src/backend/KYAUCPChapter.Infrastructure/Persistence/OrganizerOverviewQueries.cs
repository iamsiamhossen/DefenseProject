using KYAUCPChapter.Core.Domain.Clarifications;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record OpenClarificationsView(Guid ContestId, string Title, int Open);

public sealed record OrganizerOverviewView(
    int PendingStudents,
    IReadOnlyList<OpenClarificationsView> OpenClarifications,
    JudgeQueueView Judge);

public sealed class OrganizerOverviewQueries(AppDbContext db, OrganizerDirectory organizers, JudgeQueueQueries judgeQueue)
{
    public async Task<OrganizerOverviewView> GetAsync(CancellationToken cancellationToken)
    {
        var openClarifications = await (
                from clarification in db.Clarifications.AsNoTracking()
                join contest in db.Contests.AsNoTracking() on clarification.ContestId equals contest.Id
                where clarification.Status == ClarificationStatus.Open
                group clarification by new { contest.Id, contest.Title } into byContest
                orderby byContest.Count() descending, byContest.Key.Title
                select new OpenClarificationsView(byContest.Key.Id, byContest.Key.Title, byContest.Count()))
            .ToListAsync(cancellationToken);

        return new OrganizerOverviewView(
            await organizers.CountPendingStudentsAsync(cancellationToken),
            openClarifications,
            await judgeQueue.GetAsync(cancellationToken));
    }
}
