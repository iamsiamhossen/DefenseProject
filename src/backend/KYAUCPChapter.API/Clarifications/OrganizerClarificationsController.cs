using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Clarifications;

[ApiController]
[Route("api/organizer/contests/{contestId:guid}")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerClarificationsController(
    ContestQueries contests,
    ClarificationService service,
    ClarificationQueries clarifications,
    ILogger<OrganizerClarificationsController> logger) : ControllerBase
{
    [HttpGet("clarifications")]
    public async Task<ActionResult<IReadOnlyList<OrganizerClarificationView>>> List(Guid contestId, CancellationToken cancellationToken)
    {
        if (await contests.FindAsync(contestId, includeDrafts: true, cancellationToken) is null)
        {
            return NotFound();
        }

        return await clarifications.ListForOrganizerAsync(contestId, cancellationToken);
    }

    [HttpPost("clarifications/{clarificationId:guid}/answer")]
    public async Task<IActionResult> Answer(Guid contestId, Guid clarificationId, AnswerClarificationRequest request, CancellationToken cancellationToken)
    {
        var organizerId = User.GetUserId();
        if (!await service.ReplyAsync(contestId, clarificationId, request.Answer!, request.Audience!.Value, organizerId, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Clarification {ClarificationId} answered for {Audience} by organizer {UserId}", clarificationId, request.Audience, organizerId);
        return NoContent();
    }

    [HttpPost("clarifications/{clarificationId:guid}/dismiss")]
    public async Task<IActionResult> Dismiss(Guid contestId, Guid clarificationId, CancellationToken cancellationToken)
    {
        var organizerId = User.GetUserId();
        if (!await service.DismissAsync(contestId, clarificationId, organizerId, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Clarification {ClarificationId} dismissed by organizer {UserId}", clarificationId, organizerId);
        return NoContent();
    }

    [HttpPost("announcements")]
    public async Task<IActionResult> Announce(Guid contestId, AnnouncementRequest request, CancellationToken cancellationToken)
    {
        var organizerId = User.GetUserId();
        var announcement = await service.AnnounceAsync(contestId, organizerId, request.ProblemId, request.Text!, cancellationToken);
        if (announcement is null)
        {
            return NotFound();
        }

        logger.LogInformation("Announcement {ClarificationId} posted in contest {ContestId} by organizer {UserId}", announcement.Id, contestId, organizerId);
        return StatusCode(StatusCodes.Status201Created, new { announcement.Id });
    }
}
