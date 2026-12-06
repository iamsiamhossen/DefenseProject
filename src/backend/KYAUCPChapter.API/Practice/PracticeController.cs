using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Practice;

[ApiController]
[Route("api/practice/problems")]
[AllowAnonymous]
public sealed class PracticeController(PracticeQueries practice) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<PracticeProblem>> List(CancellationToken cancellationToken) =>
        practice.ListAsync(User.IsInRole(Roles.Student) ? User.GetUserId() : null, cancellationToken);
}
