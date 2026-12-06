using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Domain.Signals;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Submissions;

public sealed class SignalRequest
{
    [Required]
    public SignalKind? Kind { get; init; }
}

public sealed record SignalRecordedResponse(Guid? Id);

[ApiController]
[Route("api/contests/{contestId:guid}/signals")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class ContestSignalsController(SignalService signals) : ControllerBase
{
    [HttpPost]
    public async Task<SignalRecordedResponse> Record(Guid contestId, SignalRequest request, CancellationToken cancellationToken) =>
        new(await signals.RecordAsync(contestId, User.GetUserId(), request.Kind!.Value, cancellationToken));

    [HttpPost("{signalId:guid}/end")]
    public async Task<IActionResult> EndWindowLeave(Guid contestId, Guid signalId, CancellationToken cancellationToken)
    {
        await signals.EndWindowLeaveAsync(contestId, User.GetUserId(), signalId, cancellationToken);
        return NoContent();
    }
}
