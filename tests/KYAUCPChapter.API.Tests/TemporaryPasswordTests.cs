using System.Net;

namespace KYAUCPChapter.API.Tests;

public sealed class TemporaryPasswordTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string NewPassword = "NewPass2026";
    private const string BlockedTitle = "Set a new password before continuing.";

    [Fact]
    public async Task Organizer_sets_a_temporary_password_and_the_student_must_change_it()
    {
        var organizer = await SignedInOrganizerAsync();
        var (_, studentUserId) = await RegisteredStudentAsync("221-15-001");

        var temporary = await IssueAsync(organizer, studentUserId);

        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);
        var student = NewClient();
        var login = await LoginAsync(student, "221-15-001", temporary);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.True((await ReadJsonAsync(login)).GetProperty("mustChangePassword").GetBoolean());

        var blocked = await student.GetAsync("/api/me/profile");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Equal(BlockedTitle, (await ReadJsonAsync(blocked)).GetProperty("title").GetString());

        Assert.Equal(["CurrentPassword"], await ErrorKeysAsync(await PostAsync(student, "/api/auth/change-password", new { currentPassword = "Wrong2026x", newPassword = NewPassword })));
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync("/api/me/profile")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(student, "/api/auth/change-password", new { currentPassword = temporary, newPassword = NewPassword })).StatusCode);
        Assert.False((await ReadJsonAsync(await student.GetAsync("/api/auth/me"))).GetProperty("mustChangePassword").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await student.GetAsync("/api/me/profile")).StatusCode);

        var fresh = NewClient();
        var relogin = await LoginAsync(fresh, "221-15-001", NewPassword);
        Assert.Equal(HttpStatusCode.OK, relogin.StatusCode);
        Assert.False((await ReadJsonAsync(relogin)).GetProperty("mustChangePassword").GetBoolean());
    }

    [Fact]
    public async Task Issuing_a_temporary_password_also_clears_a_lockout()
    {
        var organizer = await SignedInOrganizerAsync();
        var (_, studentUserId) = await RegisteredStudentAsync("221-15-001");
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await LoginAsync(NewClient(), "221-15-001", "Wr0ng!Password");
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);

        var temporary = await IssueAsync(organizer, studentUserId);

        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "221-15-001", temporary)).StatusCode);
    }

    [Fact]
    public async Task Issuing_again_replaces_the_previous_temporary_password()
    {
        var organizer = await SignedInOrganizerAsync();
        var (_, studentUserId) = await RegisteredStudentAsync("221-15-001");

        var first = await IssueAsync(organizer, studentUserId);
        var second = await IssueAsync(organizer, studentUserId);

        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "221-15-001", first)).StatusCode);
        var student = NewClient();
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(student, "221-15-001", second)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(student, "/api/auth/change-password", new { currentPassword = second, newPassword = NewPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await student.GetAsync("/api/me/profile")).StatusCode);
    }

    [Fact]
    public async Task Only_organizers_can_issue_and_only_for_student_accounts()
    {
        var organizer = await SignedInOrganizerAsync("organizer@kyau.test");
        var (student, studentUserId) = await RegisteredStudentAsync("221-15-001");
        var organizerId = (await ReadJsonAsync(await organizer.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"/api/organizer/students/{organizerId}/temporary-password")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"/api/organizer/students/{Guid.NewGuid()}/temporary-password")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student, $"/api/organizer/students/{studentUserId}/temporary-password")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"/api/organizer/students/{studentUserId}/password-reset")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, "/api/auth/reset-password", new { userId = studentUserId, token = "x", password = NewPassword })).StatusCode);
    }

    private static async Task<string> IssueAsync(HttpClient organizer, Guid studentUserId)
    {
        var response = await PostAsync(organizer, $"/api/organizer/students/{studentUserId}/temporary-password");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("password").GetString()!;
    }
}
