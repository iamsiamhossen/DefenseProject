using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using MySql.Data.MySqlClient;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record StudentRow(Guid Id, string FullName, string? StudentId, string? Batch, string? Department, StudentApprovalStatus ApprovalStatus, bool IsDisabled, DateTime? LockedUntil);

public sealed record StudentListView(IReadOnlyList<StudentRow> Students, IReadOnlyList<string> Batches, int Pending, int Approved, int Rejected);

public sealed record StudentStatsView(
    int ContestsParticipated,
    int ProblemsSolved,
    int TeamProblemsSolved,
    int TotalSubmissions,
    int JudgedSubmissions,
    int AcceptedSubmissions);

public sealed record StudentProfileView(
    Guid Id,
    string FullName,
    string? StudentId,
    string? Batch,
    string? Department,
    StudentApprovalStatus ApprovalStatus,
    string? ApprovalReason,
    DateTime? ApprovalChangedAt,
    DateTime? DisabledAt,
    StudentStatsView Stats,
    IReadOnlyList<ContestHistoryItem> RecentContests);

public sealed class StudentDirectory(AppDbContext db, ContestHistoryQueries history, TimeProvider timeProvider)
{
    public const int RecentContestCount = 10;

    private const int DuplicateEntryErrorNumber = 1062;

    private const int RowIsReferencedErrorNumber = 1451;

    private const string StillReferencedMessage = "This student has contest registrations or submissions, so the account can't be deleted. Disable it instead.";

    public async Task<StudentListView> ListAsync(string? search, string? batch, StudentApprovalStatus? status, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var students = (await Students()
                .Select(u => new { u.Id, u.FullName, u.StudentId, u.Batch, u.Department, u.ApprovalStatus, u.DisabledAt, u.LockoutEnd })
                .ToListAsync(cancellationToken))
            .Select(u => new StudentRow(
                u.Id,
                u.FullName,
                u.StudentId,
                u.Batch,
                u.Department,
                u.ApprovalStatus,
                u.DisabledAt != null,
                u.LockoutEnd > now ? u.LockoutEnd.Value.UtcDateTime : null))
            .ToList();

        var needle = search?.Trim() ?? string.Empty;
        var batchFilter = batch?.Trim() ?? string.Empty;
        var filtered = students
            .Where(s => needle.Length == 0
                || (s.StudentId?.Contains(needle, StringComparison.OrdinalIgnoreCase) ?? false)
                || s.FullName.Contains(needle, StringComparison.OrdinalIgnoreCase))
            .Where(s => batchFilter.Length == 0 || string.Equals(s.Batch?.Trim(), batchFilter, StringComparison.OrdinalIgnoreCase))
            .ToList();
        var counts = filtered.CountBy(s => s.ApprovalStatus).ToDictionary();

        return new StudentListView(
            [.. filtered
                .Where(s => status is null || s.ApprovalStatus == status)
                .OrderBy(s => s.ApprovalStatus != StudentApprovalStatus.Pending)
                .ThenBy(s => s.FullName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(s => s.StudentId, StringComparer.OrdinalIgnoreCase)],
            [.. students
                .Select(s => s.Batch?.Trim())
                .OfType<string>()
                .Where(b => b.Length > 0)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Order(StringComparer.OrdinalIgnoreCase)],
            counts.GetValueOrDefault(StudentApprovalStatus.Pending),
            counts.GetValueOrDefault(StudentApprovalStatus.Approved),
            counts.GetValueOrDefault(StudentApprovalStatus.Rejected));
    }

    public async Task<StudentProfileView?> GetProfileAsync(Guid userId, CancellationToken cancellationToken)
    {
        var student = await Students().SingleOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (student is null)
        {
            return null;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var contests = (await history.ListAsync(userId, cancellationToken))
            .Where(c => c.Status != RegistrationStatus.Withdrawn && c.StartsAt <= now)
            .ToList();

        var judged = db.Submissions.AsNoTracking().Where(s => s.Status == SubmissionStatus.Completed && s.Verdict != null);
        var ownSolved = await judged
            .Where(s => s.SubmittedByUserId == userId && s.Verdict == Verdict.Accepted)
            .Select(s => s.ProblemId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var teamRegistrationIds = await db.ContestRegistrations.AsNoTracking()
            .Where(r => r.TeamId != null
                && r.Status != RegistrationStatus.Withdrawn
                && db.TeamMembers.Any(m => m.TeamId == r.TeamId && m.UserId == userId))
            .Select(r => r.Id)
            .ToListAsync(cancellationToken);
        var teamSolved = await judged
            .Where(s => s.Verdict == Verdict.Accepted && s.RegistrationId != null && teamRegistrationIds.Contains(s.RegistrationId.Value))
            .Select(s => s.ProblemId)
            .Distinct()
            .ToListAsync(cancellationToken);
        var own = await db.Submissions.AsNoTracking()
            .Where(s => s.SubmittedByUserId == userId && s.Status != SubmissionStatus.Cancelled)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Total = g.Count(),
                Judged = g.Count(s => s.Status == SubmissionStatus.Completed && s.Verdict != null),
                Accepted = g.Count(s => s.Status == SubmissionStatus.Completed && s.Verdict == Verdict.Accepted)
            })
            .SingleOrDefaultAsync(cancellationToken);

        return new StudentProfileView(
            student.Id,
            student.FullName,
            student.StudentId,
            student.Batch,
            student.Department,
            student.ApprovalStatus,
            student.ApprovalReason,
            student.ApprovalChangedAt,
            student.DisabledAt,
            new StudentStatsView(
                contests.Count,
                ownSolved.Count,
                teamSolved.Except(ownSolved).Count(),
                own?.Total ?? 0,
                own?.Judged ?? 0,
                own?.Accepted ?? 0),
            [.. contests.Take(RecentContestCount)]);
    }

    public Task ApproveAsync(Guid userId, Guid organizerId, CancellationToken cancellationToken) =>
        ChangeApprovalAsync(userId, organizerId, StudentApprovalStatus.Approved, null, cancellationToken);

    public Task RejectAsync(Guid userId, Guid organizerId, string reason, CancellationToken cancellationToken)
    {
        var trimmed = reason.Trim();
        if (trimmed.Length == 0)
        {
            throw new DomainException("Give a reason the student will see.");
        }

        if (trimmed.Length > FieldLengths.ApprovalReason)
        {
            throw new DomainException($"The reason must be at most {FieldLengths.ApprovalReason} characters.");
        }

        return ChangeApprovalAsync(userId, organizerId, StudentApprovalStatus.Rejected, trimmed, cancellationToken);
    }

    public async Task<string?> CorrectStudentIdAsync(Guid userId, string studentId, CancellationToken cancellationToken)
    {
        var corrected = studentId.Trim();
        if (!StudentNumbers.AreDigitsOnly(corrected))
        {
            throw new DomainException("Enter the student ID using digits only.");
        }

        if (corrected.Length > FieldLengths.StudentId)
        {
            throw new DomainException($"The student ID must be at most {FieldLengths.StudentId} characters.");
        }

        var student = await StudentAsync(userId, cancellationToken);
        if (student.StudentId == corrected)
        {
            throw new DomainException("That is already this student's ID.");
        }

        var normalized = AccountService.NormalizeStudentId(corrected);
        if (await db.Users.AnyAsync(u => u.Id != userId && u.NormalizedStudentId == normalized, cancellationToken))
        {
            throw new DomainException("Another account already uses this student ID.");
        }

        var previous = student.StudentId;
        student.StudentId = corrected;
        student.NormalizedStudentId = normalized;
        await SaveAsync(student, rotateSecurityStamp: false, cancellationToken);
        return previous;
    }

    public async Task DisableAsync(Guid userId, Guid organizerId, CancellationToken cancellationToken)
    {
        var student = await StudentAsync(userId, cancellationToken);
        if (student.DisabledAt is not null)
        {
            throw new DomainException("This account is already disabled.");
        }

        student.DisabledAt = timeProvider.GetUtcNow().UtcDateTime;
        student.DisabledByUserId = organizerId;
        await SaveAsync(student, rotateSecurityStamp: true, cancellationToken);
    }

    public async Task EnableAsync(Guid userId, CancellationToken cancellationToken)
    {
        var student = await StudentAsync(userId, cancellationToken);
        if (student.DisabledAt is null)
        {
            throw new DomainException("This account is not disabled.");
        }

        student.DisabledAt = null;
        student.DisabledByUserId = null;
        await SaveAsync(student, rotateSecurityStamp: false, cancellationToken);
    }

    public async Task UnlockAsync(Guid userId, CancellationToken cancellationToken)
    {
        var student = await StudentAsync(userId, cancellationToken);
        if (!(student.LockoutEnd > timeProvider.GetUtcNow()))
        {
            throw new DomainException("This account is not locked.");
        }

        student.LockoutEnd = null;
        student.AccessFailedCount = 0;
        await SaveAsync(student, rotateSecurityStamp: false, cancellationToken);
    }

    public async Task DeleteRejectedAsync(Guid userId, CancellationToken cancellationToken)
    {
        var student = await StudentAsync(userId, cancellationToken);
        if (student.ApprovalStatus != StudentApprovalStatus.Rejected)
        {
            throw new DomainException("Only rejected students can be deleted.");
        }

        var hasRecords = await db.ContestRegistrations.AnyAsync(r => r.StudentUserId == userId, cancellationToken)
            || await db.TeamMembers.AnyAsync(m => m.UserId == userId, cancellationToken)
            || await db.Submissions.AnyAsync(s => s.SubmittedByUserId == userId, cancellationToken);
        if (hasRecords)
        {
            throw new DomainException(StillReferencedMessage);
        }

        db.Users.Remove(student);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new DomainException("Someone else changed this student at the same time. Reload and try again.");
        }
        catch (DbUpdateException exception) when (exception.InnerException is MySqlException { Number: RowIsReferencedErrorNumber })
        {
            throw new DomainException(StillReferencedMessage);
        }
    }

    private async Task ChangeApprovalAsync(Guid userId, Guid organizerId, StudentApprovalStatus status, string? reason, CancellationToken cancellationToken)
    {
        var student = await StudentAsync(userId, cancellationToken);

        var allowed = status == StudentApprovalStatus.Approved
            ? student.ApprovalStatus != StudentApprovalStatus.Approved
            : student.ApprovalStatus == StudentApprovalStatus.Pending;
        if (!allowed)
        {
            throw new DomainException(status == StudentApprovalStatus.Approved
                ? "This student is already approved."
                : "Only pending students can be rejected.");
        }

        student.ApprovalStatus = status;
        student.ApprovalReason = reason;
        student.ApprovalChangedByUserId = organizerId;
        student.ApprovalChangedAt = timeProvider.GetUtcNow().UtcDateTime;
        await SaveAsync(student, rotateSecurityStamp: false, cancellationToken);
    }

    private async Task<ApplicationUser> StudentAsync(Guid userId, CancellationToken cancellationToken) =>
        await Students(tracking: true).SingleOrDefaultAsync(u => u.Id == userId, cancellationToken)
        ?? throw new StudentNotFoundException();

    private async Task SaveAsync(ApplicationUser student, bool rotateSecurityStamp, CancellationToken cancellationToken)
    {
        student.ConcurrencyStamp = Guid.NewGuid().ToString();
        if (rotateSecurityStamp)
        {
            student.SecurityStamp = Guid.NewGuid().ToString();
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new DomainException("Someone else changed this student at the same time. Reload and try again.");
        }
        catch (DbUpdateException exception) when (exception.InnerException is MySqlException { Number: DuplicateEntryErrorNumber })
        {
            throw new DomainException("Another account already uses this student ID.");
        }
    }

    private IQueryable<ApplicationUser> Students(bool tracking = false)
    {
        var users = tracking ? db.Users : db.Users.AsNoTracking();
        return from user in users
            where db.UserRoles.Any(ur => ur.UserId == user.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Name == Roles.Student))
            select user;
    }
}

public sealed class StudentNotFoundException : Exception;

public static class StudentApprovalGate
{
    public const string PendingMessage = "Your account is waiting for organizer approval. You can take part in contests once an organizer approves it.";

    public const string DisabledMessage = "This account is disabled. Ask a club organizer.";

    public static async Task EnsureStudentApprovedAsync(this AppDbContext db, Guid userId, CancellationToken cancellationToken)
    {
        var account = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.ApprovalStatus, u.ApprovalReason, u.DisabledAt })
            .SingleOrDefaultAsync(cancellationToken);

        if (account?.DisabledAt is not null)
        {
            throw new DomainException(DisabledMessage);
        }

        switch (account?.ApprovalStatus)
        {
            case StudentApprovalStatus.Approved:
                return;
            case StudentApprovalStatus.Rejected:
                throw new DomainException($"An organizer didn't approve your account: {account.ApprovalReason}");
            default:
                throw new DomainException(PendingMessage);
        }
    }

    public static async Task EnsureAccountEnabledAsync(this AppDbContext db, Guid userId, CancellationToken cancellationToken)
    {
        if (await db.Users.AnyAsync(u => u.Id == userId && u.DisabledAt != null, cancellationToken))
        {
            throw new DomainException(DisabledMessage);
        }
    }
}
