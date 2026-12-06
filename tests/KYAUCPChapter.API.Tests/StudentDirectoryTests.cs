using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class StudentDirectoryTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Students = "/api/organizer/students";

    [Fact]
    public async Task Organizers_list_students_pending_first_with_search_batch_filter_and_counts()
    {
        var organizer = await SignedInOrganizerAsync();
        await RegisteredStudentAsync("221-15-001", "Anika Rahman", batch: "Spring 52");
        await RegisteredStudentAsync("221-15-002", "Bashir Ahmed", approved: false, batch: "spring 52");
        await RegisteredStudentAsync("231-15-003", "Chaity Das", approved: false, batch: "53");

        var all = await ReadJsonAsync(await organizer.GetAsync(Students));
        Assert.Equal(["Bashir Ahmed", "Chaity Das", "Anika Rahman"], Names(all));
        Assert.Equal(["53", "Spring 52"], all.GetProperty("batches").EnumerateArray().Select(b => b.GetString()));
        Assert.Equal((2, 1, 0), (all.GetProperty("pending").GetInt32(), all.GetProperty("approved").GetInt32(), all.GetProperty("rejected").GetInt32()));
        var first = all.GetProperty("students")[0];
        Assert.Equal(("221-15-002", "spring 52", "CSE", "Pending"), (Text(first, "studentId"), Text(first, "batch"), Text(first, "department"), Text(first, "approvalStatus")));
        Assert.DoesNotContain("email", all.GetRawText(), StringComparison.OrdinalIgnoreCase);

        Assert.Equal(["Bashir Ahmed", "Anika Rahman"], Names(await ReadJsonAsync(await organizer.GetAsync($"{Students}?search=%20221-15-00%20"))));
        Assert.Equal(["Chaity Das"], Names(await ReadJsonAsync(await organizer.GetAsync($"{Students}?search=chaity"))));
        var spring = await ReadJsonAsync(await organizer.GetAsync($"{Students}?batch=SPRING%2052"));
        Assert.Equal(["Bashir Ahmed", "Anika Rahman"], Names(spring));
        Assert.Equal((1, 1), (spring.GetProperty("pending").GetInt32(), spring.GetProperty("approved").GetInt32()));
        Assert.Equal(["Bashir Ahmed", "Chaity Das"], Names(await ReadJsonAsync(await organizer.GetAsync($"{Students}?status=Pending"))));
    }

    [Fact]
    public async Task Student_administration_is_for_organizers_only()
    {
        var (student, studentUserId) = await RegisteredStudentAsync("221-15-001");

        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(Students)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync($"{Students}/{studentUserId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student, $"{Students}/{studentUserId}/approve")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().GetAsync(Students)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await SignedInOrganizerAsync()).GetAsync("/api/me/profile")).StatusCode);
    }

    [Fact]
    public async Task Pending_and_rejected_students_cannot_take_part_until_approved()
    {
        var organizer = await SignedInOrganizerAsync();
        var (student, studentUserId) = await RegisteredStudentAsync("221-15-001", approved: false);
        var leader = await StudentAsync("221-15-002", "Leader Student");
        var individual = await SeedContestAsync(Stage.BeforeStart);
        var teams = await SeedContestAsync(Stage.BeforeStart, team: (leader.Id, []));

        Assert.Contains("waiting for organizer approval", await DetailAsync(await PostAsync(student, $"{Contest(individual.ContestId)}/registration")));
        Assert.Contains("waiting for organizer approval", await DetailAsync(await PostAsync(student, $"{Contest(teams.ContestId)}/teams", new { name = "Null Pointers" })));
        var inviteCode = await InviteCodeAsync(teams.ContestId);
        Assert.Contains("waiting for organizer approval", await DetailAsync(await PostAsync(student, $"{Contest(teams.ContestId)}/teams/join", new { inviteCode })));

        var reject = $"{Students}/{studentUserId}/reject";
        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, reject, new { reason = "" })));
        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, reject, new { reason = new string('x', 501) })));
        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, reject, new { reason = "   " })));
        var rejected = await ReadJsonAsync(await PostAsync(organizer, reject, new { reason = " Student ID doesn't match the ID card. " }));
        Assert.Equal(("Rejected", "Student ID doesn't match the ID card."), (Text(rejected, "approvalStatus"), Text(rejected, "approvalReason")));

        var me = await ReadJsonAsync(await student.GetAsync("/api/auth/me"));
        Assert.Equal(("Rejected", "Student ID doesn't match the ID card."), (Text(me, "approvalStatus"), Text(me, "approvalReason")));
        Assert.Equal(
            "An organizer didn't approve your account: Student ID doesn't match the ID card.",
            await DetailAsync(await PostAsync(student, $"{Contest(individual.ContestId)}/registration")));
        Assert.Equal("Only pending students can be rejected.", await DetailAsync(await PostAsync(organizer, reject, new { reason = "Again" })));

        var approved = await ReadJsonAsync(await PostAsync(organizer, $"{Students}/{studentUserId}/approve"));
        Assert.Equal(("Approved", JsonValueKind.Null), (Text(approved, "approvalStatus"), approved.GetProperty("approvalReason").ValueKind));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(student, $"{Contest(individual.ContestId)}/registration")).StatusCode);
        Assert.Equal("This student is already approved.", await DetailAsync(await PostAsync(organizer, $"{Students}/{studentUserId}/approve")));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Students}/{Guid.NewGuid()}/approve")).StatusCode);

        await using var db = Fixture.Database.CreateContext();
        var stored = await db.Users.SingleAsync(u => u.Id == studentUserId);
        Assert.NotNull(stored.ApprovalChangedByUserId);
        Assert.NotNull(stored.ApprovalChangedAt);
    }

    [Fact]
    public async Task Profile_shows_core_statistics_and_recent_contests_to_the_student_and_organizers()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        var finished = await SeedContestAsync(Stage.Ended, team: (bashir.Id, [anika.Id]));
        await SeedContestAsync(Stage.BeforeStart, individuals: [anika.Id]);
        DateTime startsAt;
        await using (var db = Fixture.Database.CreateContext())
        {
            startsAt = await db.Contests.Where(c => c.Id == finished.ContestId).Select(c => c.Schedule.StartsAt).SingleAsync();
        }

        await SeedSubmissionAsync(finished.ContestId, anika.Id, startsAt.AddMinutes(30), s => s.Complete(Verdict.WrongAnswer, 10, 1024, startsAt.AddMinutes(31)));
        await SeedSubmissionAsync(finished.ContestId, anika.Id, startsAt.AddMinutes(42), s => s.Complete(Verdict.Accepted, 10, 1024, startsAt.AddMinutes(43)));
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5));
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-4), s => s.Fail("Judge unavailable"));
        var organizerId = (await ReadJsonAsync(await organizer.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-3), s => s.Cancel("Rejudge requested", organizerId, Now));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finished.ContestId}/finalize")).StatusCode);

        var own = await ReadJsonAsync(await anika.Client.GetAsync("/api/me/profile"));
        var viewed = await ReadJsonAsync(await organizer.GetAsync($"{Students}/{anika.Id}"));
        Assert.Equal(own.GetRawText(), viewed.GetRawText());
        Assert.Equal(("Anika Rahman", "221-15-001", "52", "CSE", "Approved"), (Text(own, "fullName"), Text(own, "studentId"), Text(own, "batch"), Text(own, "department"), Text(own, "approvalStatus")));
        var stats = own.GetProperty("stats");
        Assert.Equal((2, 1, 0, 4, 2, 1), (
            stats.GetProperty("contestsParticipated").GetInt32(),
            stats.GetProperty("problemsSolved").GetInt32(),
            stats.GetProperty("teamProblemsSolved").GetInt32(),
            stats.GetProperty("totalSubmissions").GetInt32(),
            stats.GetProperty("judgedSubmissions").GetInt32(),
            stats.GetProperty("acceptedSubmissions").GetInt32()));
        var recent = own.GetProperty("recentContests").EnumerateArray().ToList();
        Assert.Equal([running.ContestId, finished.ContestId], recent.Select(c => c.GetProperty("contestId").GetGuid()));
        Assert.Equal(("Team", 1), (Text(recent[1], "mode"), recent[1].GetProperty("result").GetProperty("rank").GetInt32()));
        Assert.DoesNotContain("email", own.GetRawText(), StringComparison.OrdinalIgnoreCase);

        var teammate = (await ReadJsonAsync(await bashir.Client.GetAsync("/api/me/profile"))).GetProperty("stats");
        Assert.Equal((1, 0, 1, 0, 0), (
            teammate.GetProperty("contestsParticipated").GetInt32(),
            teammate.GetProperty("problemsSolved").GetInt32(),
            teammate.GetProperty("teamProblemsSolved").GetInt32(),
            teammate.GetProperty("totalSubmissions").GetInt32(),
            teammate.GetProperty("judgedSubmissions").GetInt32()));
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync($"{Students}/{Guid.NewGuid()}")).StatusCode);
    }

    private async Task<string> InviteCodeAsync(Guid contestId)
    {
        await using var db = Fixture.Database.CreateContext();
        return await db.Teams.Where(t => t.ContestId == contestId).Select(t => t.InviteCode).SingleAsync();
    }

    private static IReadOnlyList<string?> Names(JsonElement list) =>
        [.. list.GetProperty("students").EnumerateArray().Select(s => s.GetProperty("fullName").GetString())];

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
