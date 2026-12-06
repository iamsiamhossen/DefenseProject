using KYAUCPChapter.Core.Domain.Clarifications;
using KYAUCPChapter.Core.Domain.Contests;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record ClarificationView(
    Guid Id,
    Guid? ProblemId,
    string? ProblemLabel,
    string? ProblemTitle,
    bool IsAnnouncement,
    bool IsMine,
    string? AskedBy,
    string? Question,
    DateTime? AskedAt,
    ClarificationStatus Status,
    ClarificationAudience? Audience,
    string? Answer,
    DateTime? AnsweredAt);

public sealed record OrganizerClarificationView(ClarificationView Clarification, string? Participant, string? AnsweredBy);

public sealed class ClarificationQueries(AppDbContext db)
{
    public async Task<List<ClarificationView>> ListForParticipantAsync(Guid contestId, Guid userId, CancellationToken cancellationToken)
    {
        var registrationId = await db.ContestRegistrations.ForParticipant(db, contestId, userId).Select(r => (Guid?)r.Id).SingleOrDefaultAsync(cancellationToken);
        var rows = await Rows(contestId)
            .Where(row => (registrationId != null && row.RegistrationId == registrationId)
                || (row.Status == ClarificationStatus.Answered && row.Audience == ClarificationAudience.AllParticipants))
            .OrderByDescending(row => row.AnsweredAt ?? row.AskedAt)
            .ThenByDescending(row => row.Id)
            .ToListAsync(cancellationToken);
        return [.. rows.Select(row =>
        {
            var mine = registrationId != null && row.RegistrationId == registrationId;
            return ToView(row, mine, mine ? row.AskedBy : null);
        })];
    }

    public async Task<List<OrganizerClarificationView>> ListForOrganizerAsync(Guid contestId, CancellationToken cancellationToken)
    {
        var rows = await Rows(contestId)
            .OrderBy(row => row.Status == ClarificationStatus.Open ? 0 : 1)
            .ThenByDescending(row => row.Status == ClarificationStatus.Open ? row.AskedAt : row.AnsweredAt)
            .ThenByDescending(row => row.Id)
            .ToListAsync(cancellationToken);
        var participants = await (
                from registration in db.ContestRegistrations.AsNoTracking()
                where registration.ContestId == contestId
                join team in db.Teams on registration.TeamId equals team.Id into teams
                from team in teams.DefaultIfEmpty()
                join student in db.Users on registration.StudentUserId equals student.Id into students
                from student in students.DefaultIfEmpty()
                select new { registration.Id, Name = team != null ? team.Name : student!.FullName })
            .ToDictionaryAsync(p => p.Id, p => p.Name, cancellationToken);
        return [.. rows.Select(row => new OrganizerClarificationView(
            ToView(row, false, row.AskedBy),
            row.RegistrationId is { } registrationId ? participants[registrationId] : null,
            row.AnsweredBy))];
    }

    private IQueryable<ClarificationRow> Rows(Guid contestId) =>
        from clarification in db.Clarifications.AsNoTracking()
        where clarification.ContestId == contestId
        join problem in db.Set<Problem>() on clarification.ProblemId equals problem.Id into problems
        from problem in problems.DefaultIfEmpty()
        join asker in db.Users on clarification.AskedByUserId equals asker.Id into askers
        from asker in askers.DefaultIfEmpty()
        join answerer in db.Users on clarification.AnsweredByUserId equals answerer.Id into answerers
        from answerer in answerers.DefaultIfEmpty()
        select new ClarificationRow
        {
            Id = clarification.Id,
            ProblemId = clarification.ProblemId,
            ProblemLabel = problem != null ? problem.Label : null,
            ProblemTitle = problem != null ? problem.Title : null,
            RegistrationId = clarification.RegistrationId,
            AskedBy = asker != null ? asker.FullName : null,
            Question = clarification.Question,
            AskedAt = clarification.AskedAt,
            Status = clarification.Status,
            Audience = clarification.Audience,
            Answer = clarification.Answer,
            AnsweredBy = answerer != null ? answerer.FullName : null,
            AnsweredAt = clarification.AnsweredAt
        };

    private static ClarificationView ToView(ClarificationRow row, bool isMine, string? askedBy) => new(
        row.Id,
        row.ProblemId,
        row.ProblemLabel,
        row.ProblemTitle,
        row.RegistrationId is null,
        isMine,
        askedBy,
        row.Question,
        row.AskedAt,
        row.Status,
        row.Audience,
        row.Answer,
        row.AnsweredAt);

    private sealed class ClarificationRow
    {
        public Guid Id { get; init; }

        public Guid? ProblemId { get; init; }

        public string? ProblemLabel { get; init; }

        public string? ProblemTitle { get; init; }

        public Guid? RegistrationId { get; init; }

        public string? AskedBy { get; init; }

        public string? Question { get; init; }

        public DateTime? AskedAt { get; init; }

        public ClarificationStatus Status { get; init; }

        public ClarificationAudience? Audience { get; init; }

        public string? Answer { get; init; }

        public string? AnsweredBy { get; init; }

        public DateTime? AnsweredAt { get; init; }
    }
}
