using System.Net;
using Microsoft.EntityFrameworkCore;
using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.API.Tests;

public sealed class StudentAccountAdministrationTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Students = "/api/organizer/students";

    [Fact]
    public async Task Organizers_correct_a_student_id_keeping_the_account_and_its_records()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001", "Anika Rahman");
        await StudentAsync("022115002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5));
        var correct = $"{Students}/{anika.Id}/student-id";

        var corrected = await ReadJsonAsync(await PostAsync(organizer, correct, new { studentId = "  022115009 " }));

        Assert.Equal(("022115009", anika.Id), (corrected.GetProperty("studentId").GetString(), corrected.GetProperty("id").GetGuid()));
        Assert.Equal(1, corrected.GetProperty("stats").GetProperty("totalSubmissions").GetInt32());
        Assert.Equal(running.ContestId, corrected.GetProperty("recentContests")[0].GetProperty("contestId").GetGuid());
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "022115001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "022115009")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(anika.Client, $"{Problems(running.ContestId)}/{running.InternalId}/submissions", new { language = "cpp17", sourceCode = "int main() {}" })).StatusCode);

        Assert.Equal("Another account already uses this student ID.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "022115002" })));
        Assert.Equal("That is already this student's ID.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "022115009" })));
        Assert.Equal("Enter the student ID using digits only.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "anika@kyau" })));
        Assert.Equal("Enter the student ID using digits only.", await DetailAsync(await PostAsync(organizer, correct, new { studentId = "221-15-010" })));
        Assert.Equal(["StudentId"], await ErrorKeysAsync(await PostAsync(organizer, correct, new { studentId = " " })));
        Assert.Equal(["StudentId"], await ErrorKeysAsync(await PostAsync(organizer, correct, new { studentId = new string('1', 51) })));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Students}/{Guid.NewGuid()}/student-id", new { studentId = "022115100" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(anika.Client, correct, new { studentId = "022115100" })).StatusCode);
    }

    [Fact]
    public async Task Disabled_students_cannot_sign_in_or_take_part_and_keep_their_records()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001", "Anika Rahman");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        var upcoming = await SeedContestAsync(Stage.BeforeStart);
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5));
        const string disabled = "This account is disabled. Ask a club organizer.";

        var profile = await ReadJsonAsync(await PostAsync(organizer, $"{Students}/{anika.Id}/disable"));
        Assert.NotEqual(System.Text.Json.JsonValueKind.Null, profile.GetProperty("disabledAt").ValueKind);
        Assert.True((await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students")[0].GetProperty("isDisabled").GetBoolean());

        var signIn = await LoginAsync(NewClient(), "022115001");
        Assert.Equal(HttpStatusCode.Forbidden, signIn.StatusCode);
        Assert.Equal(disabled, (await ReadJsonAsync(signIn)).GetProperty("title").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "022115001", "Wr0ng!Password")).StatusCode);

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
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(again, "022115001")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(again, $"{Contest(upcoming.ContestId)}/registration")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(again, $"{Students}/{anika.Id}/disable")).StatusCode);
    }

    [Fact]
    public async Task Organizers_see_locked_accounts_and_unlock_them_keeping_the_password()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001", "Anika Rahman");
        var bashir = await StudentAsync("022115002", "Bashir Ahmed");
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await LoginAsync(NewClient(), "022115001", "Wr0ng!Password");
        }

        var rows = (await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students").EnumerateArray().ToDictionary(row => row.GetProperty("id").GetGuid());
        var lockedUntil = rows[anika.Id].GetProperty("lockedUntil").GetDateTime();
        Assert.InRange(lockedUntil - DateTime.UtcNow, TimeSpan.FromMinutes(14), TimeSpan.FromMinutes(15).Add(TimeSpan.FromSeconds(5)));
        Assert.Equal(System.Text.Json.JsonValueKind.Null, rows[bashir.Id].GetProperty("lockedUntil").ValueKind);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "022115001")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(bashir.Client, $"{Students}/{anika.Id}/unlock")).StatusCode);
        Assert.Equal("This account is not locked.", await DetailAsync(await PostAsync(organizer, $"{Students}/{bashir.Id}/unlock")));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Students}/{Guid.NewGuid()}/unlock")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"{Students}/{anika.Id}/unlock")).StatusCode);

        var after = (await ReadJsonAsync(await organizer.GetAsync(Students))).GetProperty("students").EnumerateArray().Single(row => row.GetProperty("id").GetGuid() == anika.Id);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, after.GetProperty("lockedUntil").ValueKind);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "022115001")).StatusCode);
        await using var db = Fixture.Database.CreateContext();
        Assert.Equal(0, (await db.Users.SingleAsync(u => u.Id == anika.Id)).AccessFailedCount);
        anika.Client.Dispose();
        bashir.Client.Dispose();
    }

    [Fact]
    public async Task Organizers_permanently_delete_a_rejected_student_without_records()
    {
        var organizer = await SignedInOrganizerAsync();
        var (client, id) = await RegisteredStudentAsync("022115001", approved: false);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"{Students}/{id}/reject", new { reason = "Not a KYAU student." })).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(organizer, $"{Students}/{id}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync($"{Students}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "022115001")).StatusCode);
        await using (var db = Fixture.Database.CreateContext())
        {
            Assert.False(await db.Users.AnyAsync(u => u.Id == id));
            Assert.False(await db.UserRoles.AnyAsync(r => r.UserId == id));
        }

        Assert.Equal(HttpStatusCode.Created, (await RegisterAsync(NewClient(), "022115001")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteAsync(organizer, $"{Students}/{id}")).StatusCode);
        client.Dispose();
    }

    [Fact]
    public async Task Only_rejected_students_can_be_deleted()
    {
        var organizer = await SignedInOrganizerAsync();
        var pending = await RegisteredStudentAsync("022115001", approved: false);
        var approved = await StudentAsync("022115002");

        Assert.Equal("Only rejected students can be deleted.", await DetailAsync(await DeleteAsync(organizer, $"{Students}/{pending.Id}")));
        Assert.Equal("Only rejected students can be deleted.", await DetailAsync(await DeleteAsync(organizer, $"{Students}/{approved.Id}")));
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteAsync(organizer, $"{Students}/{Guid.NewGuid()}")).StatusCode);

        await using var db = Fixture.Database.CreateContext();
        Assert.Equal(2, await db.Users.CountAsync(u => u.Id == pending.Id || u.Id == approved.Id));
    }

    [Fact]
    public async Task A_rejected_student_with_a_registration_or_team_place_is_kept()
    {
        var organizer = await SignedInOrganizerAsync();
        var individual = await StudentAsync("022115001", "Individual Student");
        var leader = await StudentAsync("022115002", "Leader Student");
        var member = await StudentAsync("022115003", "Member Student");
        await SeedContestAsync(Stage.BeforeStart, individuals: [individual.Id]);
        await SeedContestAsync(Stage.BeforeStart, team: (leader.Id, [member.Id]));
        await RejectDirectlyAsync(individual.Id, member.Id);
        const string kept = "This student has contest registrations or submissions, so the account can't be deleted. Disable it instead.";

        Assert.Equal(kept, await DetailAsync(await DeleteAsync(organizer, $"{Students}/{individual.Id}")));
        Assert.Equal(kept, await DetailAsync(await DeleteAsync(organizer, $"{Students}/{member.Id}")));

        await using var db = Fixture.Database.CreateContext();
        Assert.Equal(2, await db.Users.CountAsync(u => u.Id == individual.Id || u.Id == member.Id));
    }

    [Fact]
    public async Task Students_cannot_delete_accounts()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001");
        var (_, rejectedId) = await RegisteredStudentAsync("022115002", approved: false);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"{Students}/{rejectedId}/reject", new { reason = "Duplicate account." })).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await DeleteAsync(anika.Client, $"{Students}/{rejectedId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await DeleteAsync(NewClient(), $"{Students}/{rejectedId}")).StatusCode);
    }

    private async Task RejectDirectlyAsync(params Guid[] studentIds)
    {
        await using var db = Fixture.Database.CreateContext();
        foreach (var student in await db.Users.Where(u => studentIds.Contains(u.Id)).ToListAsync())
        {
            student.ApprovalStatus = StudentApprovalStatus.Rejected;
            student.ApprovalReason = "Rejected after registering.";
        }

        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Disabling_rotates_the_security_stamp_so_open_sessions_end()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001");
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
