using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record OrganizerContestCountsView(int Draft, int Upcoming, int Running, int Ended, int Finalized);

public sealed record OrganizerActivityView(
    int ClarificationsAnswered,
    int StudentsReviewed,
    int ParticipantActions,
    int SubmissionsCancelled,
    int AccountsDisabled,
    int PendingStudents,
    OrganizerContestCountsView Contests);

public sealed record OrganizerProfileView(
    Guid Id,
    string FullName,
    string? Email,
    string? Designation,
    string? Department,
    string? Phone,
    OrganizerActivityView Activity);

public sealed record OrganizerTeamMemberView(Guid Id, string FullName, string? Email, string? Designation, string? Department, string? Phone);

public sealed record OrganizerProfileUpdate(string FullName, string? Designation, string? Department, string? Phone);

public sealed class OrganizerDirectory(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<OrganizerProfileView?> GetAsync(Guid userId, CancellationToken cancellationToken)
    {
        var organizer = await Organizers().AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, cancellationToken);
        return organizer is null ? null : await ToProfileAsync(organizer, cancellationToken);
    }

    public async Task<OrganizerProfileView?> UpdateAsync(Guid userId, OrganizerProfileUpdate update, CancellationToken cancellationToken)
    {
        var organizer = await Organizers().SingleOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (organizer is null)
        {
            return null;
        }

        var fullName = update.FullName.Trim();
        if (fullName.Length == 0)
        {
            throw new DomainException("Enter your full name.");
        }

        organizer.FullName = fullName;
        organizer.Designation = Optional(update.Designation);
        organizer.Department = Optional(update.Department);
        organizer.Phone = Optional(update.Phone);
        organizer.ConcurrencyStamp = Guid.NewGuid().ToString();
        await db.SaveChangesAsync(cancellationToken);
        return await ToProfileAsync(organizer, cancellationToken);
    }

    public async Task<List<OrganizerTeamMemberView>> ListTeamAsync(CancellationToken cancellationToken) =>
        (await Organizers().AsNoTracking()
            .Where(u => u.DisabledAt == null)
            .Select(u => new OrganizerTeamMemberView(u.Id, u.FullName, u.Email, u.Designation, u.Department, u.Phone))
            .ToListAsync(cancellationToken))
        .OrderBy(o => o.FullName, StringComparer.OrdinalIgnoreCase)
        .ToList();

    private async Task<OrganizerProfileView> ToProfileAsync(ApplicationUser organizer, CancellationToken cancellationToken)
    {
        var id = organizer.Id;
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var phases = (await db.Contests.AsNoTracking().Where(c => !c.IsPracticeLibrary).ToListAsync(cancellationToken))
            .Select(c => c.GetPhase(now))
            .CountBy(phase => phase)
            .ToDictionary();
        var pendingStudents = await CountPendingStudentsAsync(cancellationToken);

        var activity = new OrganizerActivityView(
            await db.Clarifications.CountAsync(c => c.AnsweredByUserId == id, cancellationToken),
            await db.Users.CountAsync(u => u.ApprovalChangedByUserId == id, cancellationToken),
            await db.ContestRegistrations.CountAsync(r => r.StatusChangedByUserId == id, cancellationToken),
            await db.Submissions.CountAsync(s => s.CancelledByUserId == id, cancellationToken),
            await db.Users.CountAsync(u => u.DisabledByUserId == id, cancellationToken),
            pendingStudents,
            new OrganizerContestCountsView(
                phases.GetValueOrDefault(ContestPhase.Draft),
                phases.GetValueOrDefault(ContestPhase.Published),
                phases.GetValueOrDefault(ContestPhase.Running),
                phases.GetValueOrDefault(ContestPhase.Ended),
                phases.GetValueOrDefault(ContestPhase.Finalized)));

        return new OrganizerProfileView(id, organizer.FullName, organizer.Email, organizer.Designation, organizer.Department, organizer.Phone, activity);
    }

    public Task<int> CountPendingStudentsAsync(CancellationToken cancellationToken) =>
        db.Users.CountAsync(
            u => u.ApprovalStatus == StudentApprovalStatus.Pending
                && db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Name == Roles.Student)),
            cancellationToken);

    private IQueryable<ApplicationUser> Organizers() =>
        from user in db.Users
        where db.UserRoles.Any(ur => ur.UserId == user.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Name == Roles.Organizer))
        select user;

    private static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
