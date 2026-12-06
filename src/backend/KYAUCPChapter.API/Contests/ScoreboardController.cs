using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Contests;

[ApiController]
[Route("api/contests/{contestId:guid}/scoreboard")]
[AllowAnonymous]
public sealed class ScoreboardController(ScoreboardService scoreboards) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ScoreboardView>> Get(Guid contestId, CancellationToken cancellationToken)
    {
        Guid? viewer = User.IsInRole(Roles.Student) ? User.GetUserId() : null;
        var scoreboard = await scoreboards.GetPublicAsync(contestId, viewer, cancellationToken);
        return scoreboard is null ? NotFound() : scoreboard;
    }
}
