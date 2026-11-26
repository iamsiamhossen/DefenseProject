using KYAUCPChapter.Core.Domain.Registrations;

namespace KYAUCPChapter.Infrastructure.Persistence;

internal static class RegistrationQueryExtensions
{
    public static IQueryable<ContestRegistration> ForParticipant(this IQueryable<ContestRegistration> registrations, AppDbContext db, Guid contestId, Guid userId) =>
        registrations.Where(r => r.ContestId == contestId
            && (r.StudentUserId == userId || db.TeamMembers.Any(m => m.TeamId == r.TeamId && m.UserId == userId)));
}
