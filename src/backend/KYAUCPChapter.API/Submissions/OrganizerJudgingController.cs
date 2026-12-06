using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Submissions;

public sealed record JudgingMonitorView(JudgeQueueView Queue, IReadOnlyList<MonitorSubmissionView> Submissions);

[ApiController]
[Route("api/organizer/judging")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerJudgingController(JudgeQueueQueries queue, SubmissionQueries submissions) : ControllerBase
{
    public const int RecentSubmissionLimit = 50;

    [HttpGet]
    public async Task<JudgingMonitorView> Get([FromQuery] SubmissionStatus? status, CancellationToken cancellationToken) =>
        new(await queue.GetAsync(cancellationToken), await submissions.ListRecentAsync(status, RecentSubmissionLimit, cancellationToken));
}
