using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Contests;

[ApiController]
[Route("api/leaderboard")]
[AllowAnonymous]
public sealed class LeaderboardController(LeaderboardQueries leaderboard) : ControllerBase
{
    [HttpGet]
    public Task<LeaderboardView> Get(CancellationToken cancellationToken) =>
        leaderboard.GetAsync(User.IsInRole(Roles.Student) ? User.GetUserId() : null, cancellationToken);
}
