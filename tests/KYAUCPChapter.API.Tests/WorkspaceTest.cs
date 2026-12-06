using System.Net;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Core.Domain.Teams;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public abstract class WorkspaceTest(ApiFixture fixture) : ApiTest(fixture)
{
    protected const string HiddenInput = "hidden-input-never-shown";
    protected const string HiddenOutput = "hidden-output-never-shown";

    protected static readonly DateTime Now = DateTime.UtcNow.AddTicks(-(DateTime.UtcNow.Ticks % TimeSpan.TicksPerMinute));

    protected enum Stage
    {
        Draft,
        BeforeStart,
        Running,
        Ended
    }

    protected static string Contest(Guid contestId) => $"/api/contests/{contestId}";

    protected static string Problems(Guid contestId) => $"{Contest(contestId)}/problems";

    protected static async Task<string?> ForbiddenDetailAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return (await ReadJsonAsync(response)).GetProperty("detail").GetString();
    }

    protected Task<(HttpClient Client, Guid Id)> StudentAsync(string studentId, string fullName = "Anika Rahman") => RegisteredStudentAsync(studentId, fullName);

    protected async Task<(Guid ContestId, Guid InternalId, Guid TophId)> SeedContestAsync(
        Stage stage,
        Guid[]? individuals = null,
        (Guid Leader, Guid[] Members)? team = null,
        int? freezeAfterMinutes = null)
    {
        var startsAt = stage switch
        {
            Stage.Running => Now.AddHours(-1),
            Stage.Ended => Now.AddDays(-1),
            _ => Now.AddDays(1)
        };
        var createdAt = startsAt.AddDays(-2);
        var schedule = new ContestSchedule(createdAt.AddHours(1), startsAt, startsAt, 300, freezeAfterMinutes is { } minutes ? startsAt.AddMinutes(minutes) : null);
        var contest = Core.Domain.Contests.Contest.Create("Access Contest", null, team is null ? ContestMode.Individual : ContestMode.Team, schedule, createdAt);
        var internalProblem = contest.AddInternalProblem(
            "A", "Sum", "Print a + b.\nUse 64-bit integers.", 2000, 262144, [new("1 2", "3", IsSample: true), new(HiddenInput, HiddenOutput)], createdAt);
        var tophProblem = contest.AddTophProblem("B", "Toph Reference", "toph-123", "https://toph.co/p/toph-123", createdAt);
        if (stage != Stage.Draft)
        {
            contest.Publish(createdAt);
        }

        await using var db = Fixture.Database.CreateContext();
        db.Contests.Add(contest);
        var during = schedule.RegistrationOpensAt.AddMinutes(5);
        foreach (var studentId in individuals ?? [])
        {
            db.ContestRegistrations.Add(ContestRegistration.ForStudent(contest, studentId, during));
        }

        if (team is { } seeded)
        {
            var created = Team.Create(contest, "Seeded Team", seeded.Leader, during);
            foreach (var member in seeded.Members)
            {
                created.Join(contest, member, during);
            }

            db.Teams.Add(created);
            db.ContestRegistrations.Add(ContestRegistration.ForTeam(contest, created, during));
        }

        await db.SaveChangesAsync();
        return (contest.Id, internalProblem.Id, tophProblem.Id);
    }

    protected async Task<Guid> SeedSubmissionAsync(Guid contestId, Guid studentId, DateTime receivedAt, Action<Submission>? judged = null, string label = "A")
    {
        await using var db = Fixture.Database.CreateContext();
        var contest = await db.Contests.Include(c => c.Problems).SingleAsync(c => c.Id == contestId);
        var registration = await db.ContestRegistrations.SingleAsync(r => r.ContestId == contestId
            && (r.StudentUserId == studentId || db.TeamMembers.Any(m => m.TeamId == r.TeamId && m.UserId == studentId)));
        var team = registration.TeamId is { } teamId ? await db.Teams.Include(t => t.Members).SingleAsync(t => t.Id == teamId) : null;
        var submission = Submission.Create(contest, contest.Problems.Single(p => p.Label == label), registration, team, studentId, "cpp17", "int main() {}", receivedAt);
        if (judged is not null)
        {
            submission.StartProcessing();
            judged(submission);
        }

        db.Submissions.Add(submission);
        await db.SaveChangesAsync();
        return submission.Id;
    }
}
