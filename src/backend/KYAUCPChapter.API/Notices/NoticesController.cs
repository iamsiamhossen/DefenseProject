using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Notices;

[ApiController]
[Route("api/notices")]
[AllowAnonymous]
public sealed class NoticesController(NoticeService notices) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<NoticeSummary>> List(CancellationToken cancellationToken) => notices.ListAsync(cancellationToken);

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<NoticeView>> Get(Guid id, CancellationToken cancellationToken) =>
        await notices.FindAsync(id, cancellationToken) is { } notice ? notice : NotFound();
}
