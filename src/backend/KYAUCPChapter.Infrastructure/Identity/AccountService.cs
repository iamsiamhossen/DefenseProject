using System.Security.Claims;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using MySql.Data.MySqlClient;

namespace KYAUCPChapter.Infrastructure.Identity;

public sealed record StudentRegistration(string FullName, string StudentId, string Batch, string Department, string Password);

public sealed class AccountService(AppDbContext db, UserManager<ApplicationUser> userManager, TimeProvider timeProvider)
{
    public const string DuplicateStudentIdCode = "DuplicateStudentId";

    public const string InvalidStudentIdCode = "InvalidStudentId";

    public const string InvalidBatchCode = "InvalidBatch";

    public const string OrganizerNotFoundCode = "OrganizerNotFound";

    public const string OrganizerAlreadyRemovedCode = "OrganizerAlreadyRemoved";

    public const string OrganizerNotRemovedCode = "OrganizerNotRemoved";

    public const string LastActiveOrganizerCode = "LastActiveOrganizer";

    private const int DuplicateEntryErrorNumber = 1062;

    public async Task<(IdentityResult Result, ApplicationUser? User)> RegisterStudentAsync(StudentRegistration registration, CancellationToken cancellationToken)
    {
        var studentId = registration.StudentId.Trim();
        var batch = registration.Batch.Trim();
        List<IdentityError> invalid = [];
        if (!StudentNumbers.AreDigitsOnly(studentId))
        {
            invalid.Add(new IdentityError { Code = InvalidStudentIdCode, Description = "Enter your student ID using digits only." });
        }

        if (!StudentNumbers.AreDigitsOnly(batch))
        {
            invalid.Add(new IdentityError { Code = InvalidBatchCode, Description = "Enter your batch using digits only." });
        }

        if (invalid.Count > 0)
        {
            return (IdentityResult.Failed([.. invalid]), null);
        }

        var normalizedStudentId = NormalizeStudentId(studentId);
        if (await db.Users.AnyAsync(u => u.NormalizedStudentId == normalizedStudentId, cancellationToken))
        {
            return (DuplicateStudentId(), null);
        }

        var id = Guid.CreateVersion7();
        var user = new ApplicationUser
        {
            Id = id,
            UserName = id.ToString("N"),
            FullName = registration.FullName.Trim(),
            StudentId = studentId,
            NormalizedStudentId = normalizedStudentId,
            Batch = batch,
            Department = registration.Department.Trim(),
            ApprovalStatus = StudentApprovalStatus.Pending
        };
        return await CreateWithRoleAsync(user, registration.Password, Roles.Student, cancellationToken);
    }

    public async Task<(IdentityResult Result, ApplicationUser? User)> CreateOrganizerAsync(
        string fullName,
        string email,
        string password,
        CancellationToken cancellationToken)
    {
        var trimmedEmail = email.Trim();
        if (await userManager.FindByEmailAsync(trimmedEmail) is not null)
        {
            return (IdentityResult.Failed(userManager.ErrorDescriber.DuplicateEmail(trimmedEmail)), null);
        }

        var user = new ApplicationUser
        {
            Id = Guid.CreateVersion7(),
            FullName = fullName.Trim(),
            Email = trimmedEmail,
            UserName = trimmedEmail
        };
        return await CreateWithRoleAsync(user, password, Roles.Organizer, cancellationToken);
    }

    public static string NormalizeStudentId(string studentId) => studentId.Trim().ToUpperInvariant();

    public async Task<ApplicationUser?> FindForSignInAsync(string identifier, CancellationToken cancellationToken)
    {
        var trimmed = identifier.Trim();
        if (trimmed.Contains('@'))
        {
            return await FindOrganizerAsync(trimmed);
        }

        var normalizedStudentId = NormalizeStudentId(trimmed);
        var student = await db.Users.SingleOrDefaultAsync(u => u.NormalizedStudentId == normalizedStudentId, cancellationToken);
        return student is not null && await userManager.IsInRoleAsync(student, Roles.Student) ? student : null;
    }

    public async Task<(IdentityResult Result, ApplicationUser? User)> ResetOrganizerPasswordAsync(string email, string newPassword)
    {
        var organizer = await FindOrganizerAsync(email);
        if (organizer is null)
        {
            return (OrganizerNotFound(), null);
        }

        var token = await userManager.GeneratePasswordResetTokenAsync(organizer);
        var result = await userManager.ResetPasswordAsync(organizer, token, newPassword);
        if (result.Succeeded)
        {
            await userManager.ResetAccessFailedCountAsync(organizer);
            await userManager.SetLockoutEndDateAsync(organizer, null);
        }

        return (result, organizer);
    }

    public async Task<(IdentityResult Result, ApplicationUser? User)> ChangeOrganizerEmailAsync(string currentEmail, string newEmail, CancellationToken cancellationToken)
    {
        var organizer = await FindOrganizerAsync(currentEmail);
        if (organizer is null)
        {
            return (OrganizerNotFound(), null);
        }

        var trimmed = newEmail.Trim();
        var existing = await userManager.FindByEmailAsync(trimmed);
        if (existing is not null && existing.Id != organizer.Id)
        {
            return (IdentityResult.Failed(userManager.ErrorDescriber.DuplicateEmail(trimmed)), null);
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var result = await userManager.SetUserNameAsync(organizer, trimmed);
        if (result.Succeeded)
        {
            result = await userManager.SetEmailAsync(organizer, trimmed);
        }

        if (result.Succeeded)
        {
            await transaction.CommitAsync(cancellationToken);
        }

        return (result, organizer);
    }

    public async Task<(IdentityResult Result, ApplicationUser? User)> RemoveOrganizerAsync(string email)
    {
        var organizer = await FindOrganizerAsync(email);
        if (organizer is null)
        {
            return (OrganizerNotFound(), null);
        }

        if (organizer.DisabledAt is not null)
        {
            return (Failed(OrganizerAlreadyRemovedCode, "This organizer account is already removed."), organizer);
        }

        var active = (await userManager.GetUsersInRoleAsync(Roles.Organizer)).Count(u => u.DisabledAt is null);
        if (active <= 1)
        {
            return (Failed(LastActiveOrganizerCode, "This is the only active organizer. Add another organizer before removing this one."), organizer);
        }

        organizer.DisabledAt = timeProvider.GetUtcNow().UtcDateTime;
        organizer.DisabledByUserId = null;
        return (await userManager.UpdateSecurityStampAsync(organizer), organizer);
    }

    public async Task<(IdentityResult Result, ApplicationUser? User)> RestoreOrganizerAsync(string email)
    {
        var organizer = await FindOrganizerAsync(email);
        if (organizer is null)
        {
            return (OrganizerNotFound(), null);
        }

        if (organizer.DisabledAt is null)
        {
            return (Failed(OrganizerNotRemovedCode, "This organizer account is active, not removed."), organizer);
        }

        organizer.DisabledAt = null;
        organizer.DisabledByUserId = null;
        return (await userManager.UpdateAsync(organizer), organizer);
    }

    private async Task<ApplicationUser?> FindOrganizerAsync(string email)
    {
        var organizer = await userManager.FindByEmailAsync(email.Trim());
        return organizer is not null && await userManager.IsInRoleAsync(organizer, Roles.Organizer) ? organizer : null;
    }

    private static IdentityResult OrganizerNotFound() => Failed(OrganizerNotFoundCode, "No organizer account uses this email.");

    public async Task<string?> SetTemporaryPasswordAsync(Guid studentId, CancellationToken cancellationToken)
    {
        var student = await FindStudentAccountAsync(studentId);
        if (student is null)
        {
            return null;
        }

        var password = TemporaryPassword.Generate();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var token = await userManager.GeneratePasswordResetTokenAsync(student);
        var result = await userManager.ResetPasswordAsync(student, token, password);
        if (!result.Succeeded)
        {
            throw new InvalidOperationException($"Setting a temporary password failed: {string.Join(" ", result.Errors.Select(e => e.Code))}");
        }

        await userManager.ResetAccessFailedCountAsync(student);
        await userManager.SetLockoutEndDateAsync(student, null);
        if (!(await userManager.GetClaimsAsync(student)).Any(c => c.Type == TemporaryPassword.ClaimType))
        {
            await userManager.AddClaimAsync(student, new Claim(TemporaryPassword.ClaimType, "true"));
        }

        await transaction.CommitAsync(cancellationToken);
        return password;
    }

    public async Task ClearMustChangePasswordAsync(ApplicationUser user)
    {
        var claims = (await userManager.GetClaimsAsync(user)).Where(c => c.Type == TemporaryPassword.ClaimType).ToList();
        if (claims.Count > 0)
        {
            await userManager.RemoveClaimsAsync(user, claims);
        }
    }

    private async Task<ApplicationUser?> FindStudentAccountAsync(Guid studentId)
    {
        var user = await userManager.FindByIdAsync(studentId.ToString());
        return user is not null && await userManager.IsInRoleAsync(user, Roles.Student) ? user : null;
    }

    private async Task<(IdentityResult Result, ApplicationUser? User)> CreateWithRoleAsync(
        ApplicationUser user,
        string password,
        string role,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var result = await userManager.CreateAsync(user, password);
            if (result.Succeeded)
            {
                result = await userManager.AddToRoleAsync(user, role);
            }

            if (!result.Succeeded)
            {
                return (result, null);
            }

            await transaction.CommitAsync(cancellationToken);
            return (result, user);
        }
        catch (DbUpdateException exception) when (exception.InnerException is MySqlException { Number: DuplicateEntryErrorNumber })
        {
            return (user.StudentId is null ? IdentityResult.Failed(userManager.ErrorDescriber.DuplicateEmail(user.Email!)) : DuplicateStudentId(), null);
        }
    }

    private static IdentityResult DuplicateStudentId() => Failed(DuplicateStudentIdCode, "An account with this student ID already exists.");

    private static IdentityResult Failed(string code, string description) => IdentityResult.Failed(new IdentityError { Code = code, Description = description });
}
