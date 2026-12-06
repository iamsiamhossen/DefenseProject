using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerProfileTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Me = "/api/organizer/me";

    [Fact]
    public async Task Organizers_edit_their_profile_details_and_email_stays_read_only()
    {
        var organizer = await SignedInOrganizerAsync("organizer@kyau.test");

        var updated = await ReadJsonAsync(await SendJsonAsync(organizer, HttpMethod.Put, Me, new
        {
            fullName = "  Nusrat Jahan ",
            designation = " Contest coordinator ",
            department = "CSE",
            phone = " +880 1712-345678 ",
            email = "other@kyau.test"
        }));

        Assert.Equal(("Nusrat Jahan", "Contest coordinator", "CSE", "+880 1712-345678", "organizer@kyau.test"), (
            Text(updated, "fullName"), Text(updated, "designation"), Text(updated, "department"), Text(updated, "phone"), Text(updated, "email")));
        Assert.Equal("Nusrat Jahan", (await ReadJsonAsync(await organizer.GetAsync("/api/auth/me"))).GetProperty("fullName").GetString());

        var cleared = await ReadJsonAsync(await SendJsonAsync(organizer, HttpMethod.Put, Me, new { fullName = "Nusrat Jahan", designation = " ", department = "", phone = (string?)null }));
        Assert.Equal((JsonValueKind.Null, JsonValueKind.Null, JsonValueKind.Null), (
            cleared.GetProperty("designation").ValueKind, cleared.GetProperty("department").ValueKind, cleared.GetProperty("phone").ValueKind));
    }

    [Fact]
    public async Task Profile_details_are_validated()
    {
        var organizer = await SignedInOrganizerAsync();

        Assert.Equal(["FullName"], await ErrorKeysAsync(await SendJsonAsync(organizer, HttpMethod.Put, Me, new { fullName = " " })));
        Assert.Equal(["Phone"], await ErrorKeysAsync(await SendJsonAsync(organizer, HttpMethod.Put, Me, new { fullName = "Nusrat", phone = "call me" })));
        Assert.Equal(
            ["Department", "Designation", "FullName", "Phone"],
            (await ErrorKeysAsync(await SendJsonAsync(organizer, HttpMethod.Put, Me, new
            {
                fullName = new string('n', 201),
                designation = new string('d', 101),
                department = new string('d', 101),
                phone = new string('1', 21)
            }))).Order());
    }

    [Fact]
    public async Task The_profile_summarises_the_organizers_own_activity_and_the_platform()
    {
        var organizer = await SignedInOrganizerAsync();
        var organizerId = (await ReadJsonAsync(await organizer.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();
        var anika = await StudentAsync("221-15-001");
        var pending = await RegisteredStudentAsync("221-15-002", "Bashir Ahmed", approved: false);
        await RegisteredStudentAsync("221-15-003", "Chaity Das", approved: false);
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        await SeedContestAsync(Stage.BeforeStart);
        await SeedContestAsync(Stage.Draft);
        await PostAsync(organizer, $"/api/organizer/students/{pending.Id}/approve");
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5), s => s.Cancel("Duplicate", organizerId, Now));

        var activity = (await ReadJsonAsync(await organizer.GetAsync(Me))).GetProperty("activity");

        Assert.Equal((0, 1, 0, 1, 0, 1), (
            activity.GetProperty("clarificationsAnswered").GetInt32(),
            activity.GetProperty("studentsReviewed").GetInt32(),
            activity.GetProperty("participantActions").GetInt32(),
            activity.GetProperty("submissionsCancelled").GetInt32(),
            activity.GetProperty("accountsDisabled").GetInt32(),
            activity.GetProperty("pendingStudents").GetInt32()));
        var contests = activity.GetProperty("contests");
        Assert.Equal((1, 1, 1, 0, 0), (
            contests.GetProperty("draft").GetInt32(),
            contests.GetProperty("upcoming").GetInt32(),
            contests.GetProperty("running").GetInt32(),
            contests.GetProperty("ended").GetInt32(),
            contests.GetProperty("finalized").GetInt32()));
    }

    [Fact]
    public async Task Organizers_see_the_organizer_team_and_students_see_none_of_it()
    {
        var first = await SignedInOrganizerAsync("first@kyau.test");
        await SignedInOrganizerAsync("second@kyau.test");
        await SendJsonAsync(first, HttpMethod.Put, Me, new { fullName = "Arif Hasan", designation = "Club president", phone = "01712345678" });
        var student = await SignedInStudentAsync();

        var team = (await ReadJsonAsync(await first.GetAsync("/api/organizer/team"))).EnumerateArray().ToList();

        Assert.Equal(["Arif Hasan", "Club Organizer"], team.Select(t => t.GetProperty("fullName").GetString()));
        Assert.Equal(("Club president", "01712345678", "first@kyau.test"), (Text(team[0], "designation"), Text(team[0], "phone"), Text(team[0], "email")));
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync("/api/organizer/team")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(Me)).StatusCode);
        Assert.DoesNotContain("01712345678", await (await student.GetAsync("/api/auth/me")).Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Signed_in_users_change_their_password_under_the_policy()
    {
        var organizer = await SignedInOrganizerAsync("organizer@kyau.test");
        const string change = "/api/auth/change-password";

        Assert.Equal(["CurrentPassword"], await ErrorKeysAsync(await PostAsync(organizer, change, new { currentPassword = "Wr0ngPassw0rd", newPassword = "NewPass2026" })));
        Assert.Equal(["NewPassword"], await ErrorKeysAsync(await PostAsync(organizer, change, new { currentPassword = ValidPassword, newPassword = "nouppercase1" })));
        Assert.Equal(["NewPassword"], await ErrorKeysAsync(await PostAsync(organizer, change, new { currentPassword = ValidPassword, newPassword = "TooLongPassword123" })));

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, change, new { currentPassword = ValidPassword, newPassword = "NewPass2026" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await organizer.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "organizer@kyau.test")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "organizer@kyau.test", "NewPass2026")).StatusCode);

        var student = await SignedInStudentAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(student, change, new { currentPassword = ValidPassword, newPassword = "Student2026" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(NewClient(), change, new { currentPassword = ValidPassword, newPassword = "NewPass2026" })).StatusCode);
    }

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
