using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Participation;

[ApiController]
[Route("api/me/contest-history")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class ContestHistoryController(ContestHistoryQueries history) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<ContestHistoryItem>> List(CancellationToken cancellationToken) =>
        await history.ListAsync(User.GetUserId(), cancellationToken);
}
