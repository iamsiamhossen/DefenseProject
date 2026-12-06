using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Participation;

[ApiController]
[Route("api/organizer/contests/{contestId:guid}/participants")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerParticipantsController(
    ContestQueries contests,
    ParticipantAdministration administration,
    ILogger<OrganizerParticipantsController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ParticipantAdminView>>> List(Guid contestId, [FromQuery] string? search, CancellationToken cancellationToken)
    {
        if (await contests.FindAsync(contestId, includeDrafts: true, cancellationToken) is null)
        {
            return NotFound();
        }

        return await administration.ListAsync(contestId, search, cancellationToken);
    }

    [HttpPost("{registrationId:guid}/withdraw")]
    public Task<IActionResult> Withdraw(Guid contestId, Guid registrationId, ParticipantStatusRequest request, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, registrationId, ParticipantStatusAction.Withdraw, request, cancellationToken);

    [HttpPost("{registrationId:guid}/disqualify")]
    public Task<IActionResult> Disqualify(Guid contestId, Guid registrationId, ParticipantStatusRequest request, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, registrationId, ParticipantStatusAction.Disqualify, request, cancellationToken);

    [HttpPost("{registrationId:guid}/reinstate")]
    public Task<IActionResult> Reinstate(Guid contestId, Guid registrationId, ParticipantStatusRequest request, CancellationToken cancellationToken) =>
        ChangeAsync(contestId, registrationId, ParticipantStatusAction.Reinstate, request, cancellationToken);

    private async Task<IActionResult> ChangeAsync(Guid contestId, Guid registrationId, ParticipantStatusAction action, ParticipantStatusRequest request, CancellationToken cancellationToken)
    {
        var organizerId = User.GetUserId();
        if (!await administration.ChangeStatusAsync(contestId, registrationId, action, request.Reason!, organizerId, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation(
            "Registration {RegistrationId} in contest {ContestId}: {Action} by organizer {UserId}. Reason: {Reason}",
            registrationId, contestId, action, organizerId, request.Reason!.Trim());
        return NoContent();
    }
}

public sealed class ParticipantStatusRequest
{
    [Required(ErrorMessage = "Enter the reason. It is recorded with the change.")]
    [MaxLength(ContestRegistration.MaxReasonLength, ErrorMessage = "Use at most 500 characters.")]
    public string? Reason { get; init; }
}
