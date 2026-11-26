using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Submissions;

[ApiController]
[Route("api/submission-languages")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class SubmissionLanguagesController : ControllerBase
{
    [HttpGet]
    public IReadOnlyList<SubmissionLanguage> List() => SubmissionLanguage.All;
}
