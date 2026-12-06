using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.API.Auth;

public sealed class RegisterStudentRequest
{
    [Required]
    [MaxLength(FieldLengths.FullName)]
    public string FullName { get; init; } = string.Empty;

    [Required]
    [MaxLength(FieldLengths.StudentId)]
    public string StudentId { get; init; } = string.Empty;

    [Required]
    [MaxLength(FieldLengths.Batch)]
    public string Batch { get; init; } = string.Empty;

    [Required]
    [MaxLength(FieldLengths.Department)]
    public string Department { get; init; } = string.Empty;

    [Required]
    public string Password { get; init; } = string.Empty;
}

public sealed class LoginRequest
{
    [Required]
    [MaxLength(FieldLengths.Email)]
    public string Identifier { get; init; } = string.Empty;

    [Required]
    public string Password { get; init; } = string.Empty;
}

public sealed class OrganizerAccountRequest
{
    [Required]
    [MaxLength(FieldLengths.FullName)]
    public string FullName { get; init; } = string.Empty;

    [Required]
    [EmailAddress]
    [MaxLength(FieldLengths.Email)]
    public string Email { get; init; } = string.Empty;
}

public sealed record CurrentUserResponse(
    Guid Id,
    string? Email,
    string FullName,
    string? StudentId,
    string? Batch,
    string? Department,
    StudentApprovalStatus? ApprovalStatus,
    string? ApprovalReason,
    IReadOnlyList<string> Roles,
    bool MustChangePassword);

public sealed record AntiforgeryTokenResponse(string RequestToken, string HeaderName);

public sealed class ChangePasswordRequest
{
    [Required(ErrorMessage = "Enter your current password.")]
    public string CurrentPassword { get; init; } = string.Empty;

    [Required(ErrorMessage = "Enter a new password.")]
    public string NewPassword { get; init; } = string.Empty;
}
