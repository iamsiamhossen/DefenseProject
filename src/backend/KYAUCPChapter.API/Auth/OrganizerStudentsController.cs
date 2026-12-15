using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Auth;

public sealed record TemporaryPasswordResponse(string Password);

public sealed class RejectStudentRequest
{
    [Required]
    [MaxLength(FieldLengths.ApprovalReason)]
    public string Reason { get; init; } = string.Empty;
}

public sealed class CorrectStudentIdRequest
{
    [Required]
    [MaxLength(FieldLengths.StudentId)]
    public string StudentId { get; init; } = string.Empty;
}

[ApiController]
[Route("api/organizer/students")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerStudentsController(
    AccountService accounts,
    StudentDirectory directory,
    ILogger<OrganizerStudentsController> logger) : ControllerBase
{
    [HttpGet]
    public Task<StudentListView> List(
        [FromQuery] string? search,
        [FromQuery] string? batch,
        [FromQuery] StudentApprovalStatus? status,
        CancellationToken cancellationToken) =>
        directory.ListAsync(search, batch, status, cancellationToken);

    [HttpGet("{studentId:guid}")]
    public async Task<ActionResult<StudentProfileView>> Profile(Guid studentId, CancellationToken cancellationToken)
    {
        var profile = await directory.GetProfileAsync(studentId, cancellationToken);
        return profile is null ? NotFound() : profile;
    }

    [HttpPost("{studentId:guid}/approve")]
    public Task<ActionResult<StudentProfileView>> Approve(Guid studentId, CancellationToken cancellationToken) =>
        ChangeAsync(studentId, "approved", () => directory.ApproveAsync(studentId, User.GetUserId(), cancellationToken), cancellationToken);

    [HttpPost("{studentId:guid}/reject")]
    public Task<ActionResult<StudentProfileView>> Reject(Guid studentId, RejectStudentRequest request, CancellationToken cancellationToken) =>
        ChangeAsync(studentId, "rejected", () => directory.RejectAsync(studentId, User.GetUserId(), request.Reason, cancellationToken), cancellationToken);

    [HttpPost("{id:guid}/student-id")]
    public Task<ActionResult<StudentProfileView>> CorrectStudentId(Guid id, CorrectStudentIdRequest request, CancellationToken cancellationToken) =>
        ChangeAsync(id, "corrected the student ID of", () => directory.CorrectStudentIdAsync(id, request.StudentId, cancellationToken), cancellationToken);

    [HttpPost("{studentId:guid}/disable")]
    public Task<ActionResult<StudentProfileView>> Disable(Guid studentId, CancellationToken cancellationToken) =>
        ChangeAsync(studentId, "disabled", () => directory.DisableAsync(studentId, User.GetUserId(), cancellationToken), cancellationToken);

    [HttpPost("{studentId:guid}/enable")]
    public Task<ActionResult<StudentProfileView>> Enable(Guid studentId, CancellationToken cancellationToken) =>
        ChangeAsync(studentId, "enabled", () => directory.EnableAsync(studentId, cancellationToken), cancellationToken);

    [HttpPost("{studentId:guid}/unlock")]
    public Task<ActionResult<StudentProfileView>> Unlock(Guid studentId, CancellationToken cancellationToken) =>
        ChangeAsync(studentId, "unlocked", () => directory.UnlockAsync(studentId, cancellationToken), cancellationToken);

    [HttpDelete("{studentId:guid}")]
    public async Task<IActionResult> Delete(Guid studentId, CancellationToken cancellationToken)
    {
        try
        {
            await directory.DeleteRejectedAsync(studentId, cancellationToken);
        }
        catch (StudentNotFoundException)
        {
            return NotFound();
        }

        logger.LogInformation("Organizer {OrganizerId} deleted rejected student {StudentId}", User.GetUserId(), studentId);
        return NoContent();
    }

    [HttpPost("{studentId:guid}/temporary-password")]
    public async Task<ActionResult<TemporaryPasswordResponse>> SetTemporaryPassword(Guid studentId, CancellationToken cancellationToken)
    {
        var password = await accounts.SetTemporaryPasswordAsync(studentId, cancellationToken);
        if (password is null)
        {
            return NotFound();
        }

        logger.LogInformation("Organizer {OrganizerId} set a temporary password for student {StudentId}", User.GetUserId(), studentId);
        return new TemporaryPasswordResponse(password);
    }

    private async Task<ActionResult<StudentProfileView>> ChangeAsync(Guid studentId, string outcome, Func<Task> change, CancellationToken cancellationToken)
    {
        try
        {
            await change();
        }
        catch (StudentNotFoundException)
        {
            return NotFound();
        }

        logger.LogInformation("Organizer {OrganizerId} {Outcome} student {StudentId}", User.GetUserId(), outcome, studentId);
        return (await directory.GetProfileAsync(studentId, cancellationToken))!;
    }
}
