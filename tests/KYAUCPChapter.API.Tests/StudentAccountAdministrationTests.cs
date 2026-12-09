using System.Net;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class StudentAccountAdministrationTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Students = "/api/organizer/students";

    [Fact]
    public async Task Organizers_correct_a_student_id_keeping_the_account_and_its_records()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        await StudentAsync("221-15-002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5));
        var correct = $"{Students}/{anika.Id}/student-id";

        var corrected = await ReadJsonAsync(await PostAsync(organizer, correct, new { studentId = "  221-15-009 " }));

        Assert.Equal(("221-15-009", anika.Id), (corrected.GetProperty("studentId").GetString(), corrected.GetProperty("id").GetGuid()));
        Assert.Equal(1, corrected.GetProperty("stats").GetProperty("totalSubmissions").GetInt32());
        Assert.Equal(running.ContestId, corrected.GetProperty("recentContests")[0].GetProperty("contestId").GetGuid());
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "221-15-009")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(anika.Client, $"{Problems(running.ContestId)}/{running.InternalId}/submissions", new { language = "cpp17", sourceCode = "int main() {}" })).StatusCode);

        Assert.Equal("Another account already uses this student ID.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "221-15-002" })));
        Assert.Equal("That is already this student's ID.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "221-15-009" })));
        Assert.Equal("Enter the student ID without an @ sign.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "anika@kyau" })));
        Assert.Equal(["StudentId"], await ErrorKeysAsync(await PostAsync(organizer, correct, new { studentId = " " })));
        Assert.Equal(["StudentId"], await ErrorKeysAsync(await PostAsync(organizer, correct, new { studentId = new string('1', 51) })));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Students}/{Guid.NewGuid()}/student-id", new { studentId = "221-15-100" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(anika.Client, correct, new { studentId = "221-15-100" })).StatusCode);
    }

    [Fact]
    public async Task Correcting_only_the_letter_case_is_allowed()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("cse-221-001");

        var corrected = await ReadJsonAsync(await PostAsync(organizer, $"{Students}/{student.Id}/student-id", new { studentId = "CSE-221-001" }));

        Assert.Equal("CSE-221-001", corrected.GetProperty("studentId").GetString());
    }

    [Fact]
    public async Task Disabled_students_cannot_sign_in_or_take_part_and_keep_their_records()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        var upcoming = await SeedContestAsync(Stage.BeforeStart);
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5));
        const string disabled = "This account is disabled. Ask a club organizer.";

        var profile = await ReadJsonAsync(await PostAsync(organizer, $"{Students}/{anika.Id}/disable"));
        Assert.NotEqual(System.Text.Json.JsonValueKind.Null, profile.GetProperty("disabledAt").ValueKind);
        Assert.True((await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students")[0].GetProperty("isDisabled").GetBoolean());

        var signIn = await LoginAsync(NewClient(), "221-15-001");
        Assert.Equal(HttpStatusCode.Forbidden, signIn.StatusCode);
        Assert.Equal(disabled, (await ReadJsonAsync(signIn)).GetProperty("title").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001", "Wr0ng!Password")).StatusCode);

        Assert.Equal(disabled, await DetailAsync(await PostAsync(anika.Client, $"{Problems(running.ContestId)}/{running.InternalId}/submissions", new { language = "cpp17", sourceCode = "int main() {}" })));
        Assert.Equal(disabled, await DetailAsync(await PostAsync(anika.Client, $"{Contest(upcoming.ContestId)}/registration")));
        Assert.Equal(disabled, await DetailAsync(await PostAsync(anika.Client, $"{Contest(running.ContestId)}/clarifications", new { question = "Is input sorted?" })));
        Assert.Equal("This account is already disabled.", await DetailAsync(await PostAsync(organizer, $"{Students}/{anika.Id}/disable")));

        await using (var db = Fixture.Database.CreateContext())
        {
            Assert.True(await db.ContestRegistrations.AnyAsync(r => r.StudentUserId == anika.Id));
            Assert.Equal(1, await db.Submissions.CountAsync(s => s.SubmittedByUserId == anika.Id));
            Assert.NotNull((await db.Users.SingleAsync(u => u.Id == anika.Id)).DisabledByUserId);
        }

        var enabled = await ReadJsonAsync(await PostAsync(organizer, $"{Students}/{anika.Id}/enable"));
        Assert.Equal(System.Text.Json.JsonValueKind.Null, enabled.GetProperty("disabledAt").ValueKind);
        Assert.Equal("This account is not disabled.", await DetailAsync(await PostAsync(organizer, $"{Students}/{anika.Id}/enable")));
        var again = NewClient();
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(again, "221-15-001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(again, $"{Contest(upcoming.ContestId)}/registration")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(again, $"{Students}/{anika.Id}/disable")).StatusCode);
    }

    [Fact]
    public async Task Organizers_see_locked_accounts_and_unlock_them_keeping_the_password()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await LoginAsync(NewClient(), "221-15-001", "Wr0ng!Password");
        }

        var rows = (await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students").EnumerateArray().ToDictionary(row => row.GetProperty("id").GetGuid());
        var lockedUntil = rows[anika.Id].GetProperty("lockedUntil").GetDateTime();
        Assert.InRange(lockedUntil - DateTime.UtcNow, TimeSpan.FromMinutes(14), TimeSpan.FromMinutes(15).Add(TimeSpan.FromSeconds(5)));
        Assert.Equal(System.Text.Json.JsonValueKind.Null, rows[bashir.Id].GetProperty("lockedUntil").ValueKind);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(bashir.Client, $"{Students}/{anika.Id}/unlock")).StatusCode);
        Assert.Equal("This account is not locked.", await DetailAsync(await PostAsync(organizer, $"{Students}/{bashir.Id}/unlock")));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Students}/{Guid.NewGuid()}/unlock")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"{Students}/{anika.Id}/unlock")).StatusCode);

        var after = (await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students").EnumerateArray().Single(row => row.GetProperty("id").GetGuid() == anika.Id);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, after.GetProperty("lockedUntil").ValueKind);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);
        await using var db = Fixture.Database.CreateContext();
        Assert.Equal(0, (await db.Users.SingleAsync(u => u.Id == anika.Id)).AccessFailedCount);
        anika.Client.Dispose();
        bashir.Client.Dispose();
    }

    [Fact]
    public async Task Disabling_rotates_the_security_stamp_so_open_sessions_end()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001");
        string before;
        await using (var db = Fixture.Database.CreateContext())
        {
            before = (await db.Users.SingleAsync(u => u.Id == anika.Id)).SecurityStamp!;
        }

        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"{Students}/{anika.Id}/disable")).StatusCode);

        await using var after = Fixture.Database.CreateContext();
        Assert.NotEqual(before, (await after.Users.SingleAsync(u => u.Id == anika.Id)).SecurityStamp);
    }
}
