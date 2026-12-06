using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Auth;

[ApiController]
[Route("api/me/profile")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class StudentProfileController(StudentDirectory directory) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<StudentProfileView>> Get(CancellationToken cancellationToken)
    {
        var profile = await directory.GetProfileAsync(User.GetUserId(), cancellationToken);
        return profile is null ? NotFound() : profile;
    }
}
