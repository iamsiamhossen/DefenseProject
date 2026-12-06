using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Notices;

[ApiController]
[Route("api/organizer/notices")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerNoticesController(NoticeService notices, ILogger<OrganizerNoticesController> logger) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<NoticeView>> Publish(NoticeRequest request, CancellationToken cancellationToken)
    {
        var notice = await notices.PublishAsync(request.Title!, request.Body!, User.GetUserId(), cancellationToken);
        logger.LogInformation("Notice {NoticeId} published", notice.Id);
        return CreatedAtAction(nameof(NoticesController.Get), "Notices", new { id = notice.Id }, await notices.FindAsync(notice.Id, cancellationToken));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<NoticeView>> Edit(Guid id, NoticeRequest request, CancellationToken cancellationToken)
    {
        if (await notices.EditAsync(id, request.Title!, request.Body!, cancellationToken) is null)
        {
            return NotFound();
        }

        logger.LogInformation("Notice {NoticeId} edited", id);
        return (await notices.FindAsync(id, cancellationToken))!;
    }

    [HttpPost("{id:guid}/pin")]
    public Task<ActionResult<NoticeView>> Pin(Guid id, CancellationToken cancellationToken) => SetPinnedAsync(id, true, cancellationToken);

    [HttpPost("{id:guid}/unpin")]
    public Task<ActionResult<NoticeView>> Unpin(Guid id, CancellationToken cancellationToken) => SetPinnedAsync(id, false, cancellationToken);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        if (!await notices.RemoveAsync(id, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Notice {NoticeId} deleted", id);
        return NoContent();
    }

    private async Task<ActionResult<NoticeView>> SetPinnedAsync(Guid id, bool pinned, CancellationToken cancellationToken)
    {
        if (!await notices.SetPinnedAsync(id, pinned, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Notice {NoticeId} {Action}", id, pinned ? "pinned" : "unpinned");
        return (await notices.FindAsync(id, cancellationToken))!;
    }
}
