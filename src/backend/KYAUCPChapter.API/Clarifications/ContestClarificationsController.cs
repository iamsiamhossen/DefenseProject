using KYAUCPChapter.API.Security;
using KYAUCPChapter.API.Submissions;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KYAUCPChapter.API.Clarifications;

[ApiController]
[Route("api/contests/{contestId:guid}/clarifications")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class ContestClarificationsController(
    ContestQueries contests,
    ParticipationQueries participation,
    ClarificationService service,
    ClarificationQueries clarifications,
    ILogger<ContestClarificationsController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ClarificationView>>> List(Guid contestId, CancellationToken cancellationToken) =>
        await DenyAsync(contestId, cancellationToken) ?? Ok(await clarifications.ListForParticipantAsync(contestId, User.GetUserId(), cancellationToken));

    [HttpPost]
    [EnableRateLimiting(SubmissionRateLimit.ClarificationPolicyName)]
    public async Task<ActionResult<ClarificationView>> Ask(Guid contestId, AskClarificationRequest request, CancellationToken cancellationToken)
    {
        if (await DenyAsync(contestId, cancellationToken) is { } denied)
        {
            return denied;
        }

        var userId = User.GetUserId();
        var clarification = await service.AskAsync(contestId, userId, request.ProblemId, request.Question!, cancellationToken);
        if (clarification is null)
        {
            return NotFound();
        }

        logger.LogInformation("Clarification {ClarificationId} asked in contest {ContestId}", clarification.Id, contestId);
        var mine = await clarifications.ListForParticipantAsync(contestId, userId, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, mine.Single(c => c.Id == clarification.Id));
    }

    private async Task<ActionResult?> DenyAsync(Guid contestId, CancellationToken cancellationToken)
    {
        if (await contests.FindAsync(contestId, includeDrafts: false, cancellationToken) is null)
        {
            return NotFound();
        }

        return await participation.IsParticipantAsync(contestId, User.GetUserId(), cancellationToken)
            ? null
            : Problem(statusCode: StatusCodes.Status403Forbidden, detail: "Only registered participants can use this contest's clarifications.");
    }
}
