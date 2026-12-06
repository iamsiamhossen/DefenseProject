using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Auth;

[ApiController]
[Route("api/organizer/overview")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerOverviewController(OrganizerOverviewQueries overview) : ControllerBase
{
    [HttpGet]
    public Task<OrganizerOverviewView> Get(CancellationToken cancellationToken) => overview.GetAsync(cancellationToken);
}
