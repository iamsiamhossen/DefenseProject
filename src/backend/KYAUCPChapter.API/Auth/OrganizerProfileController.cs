using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Auth;

public sealed class UpdateOrganizerProfileRequest
{
    [Required(ErrorMessage = "Enter your full name.")]
    [MaxLength(FieldLengths.FullName)]
    public string FullName { get; init; } = string.Empty;

    [MaxLength(FieldLengths.Designation)]
    public string? Designation { get; init; }

    [MaxLength(FieldLengths.Department)]
    public string? Department { get; init; }

    [MaxLength(FieldLengths.Phone)]
    [RegularExpression(@"^\s*\+?[0-9][0-9 ()-]{5,18}\s*$", ErrorMessage = "Enter a phone number using digits, spaces, +, - or brackets.")]
    public string? Phone { get; init; }
}

[ApiController]
[Route("api/organizer")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerProfileController(OrganizerDirectory organizers, ILogger<OrganizerProfileController> logger) : ControllerBase
{
    [HttpGet("me")]
    public async Task<ActionResult<OrganizerProfileView>> Get(CancellationToken cancellationToken)
    {
        var profile = await organizers.GetAsync(User.GetUserId(), cancellationToken);
        return profile is null ? NotFound() : profile;
    }

    [HttpPut("me")]
    public async Task<ActionResult<OrganizerProfileView>> Update(UpdateOrganizerProfileRequest request, CancellationToken cancellationToken)
    {
        var profile = await organizers.UpdateAsync(
            User.GetUserId(),
            new OrganizerProfileUpdate(request.FullName, request.Designation, request.Department, request.Phone),
            cancellationToken);
        if (profile is null)
        {
            return NotFound();
        }

        logger.LogInformation("Organizer {OrganizerId} updated their profile", profile.Id);
        return profile;
    }

    [HttpGet("team")]
    public async Task<IReadOnlyList<OrganizerTeamMemberView>> Team(CancellationToken cancellationToken) =>
        await organizers.ListTeamAsync(cancellationToken);
}
