using Microsoft.AspNetCore.Identity;

namespace KYAUCPChapter.Infrastructure.Identity;

public sealed class ApplicationUser : IdentityUser<Guid>
{
    public string FullName { get; set; } = string.Empty;

    public string? StudentId { get; set; }

    public string? NormalizedStudentId { get; set; }

    public string? Batch { get; set; }

    public string? Department { get; set; }

    public string? Designation { get; set; }

    public string? Phone { get; set; }

    public StudentApprovalStatus ApprovalStatus { get; set; } = StudentApprovalStatus.Approved;

    public string? ApprovalReason { get; set; }

    public Guid? ApprovalChangedByUserId { get; set; }

    public DateTime? ApprovalChangedAt { get; set; }

    public DateTime? DisabledAt { get; set; }

    public Guid? DisabledByUserId { get; set; }
}
