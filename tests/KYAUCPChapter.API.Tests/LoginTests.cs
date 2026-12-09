using System.Net;
using System.Text.Json;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace KYAUCPChapter.API.Tests;

public sealed class LoginTests(ApiFixture fixture) : ApiTest(fixture)
{
    [Fact]
    public async Task Login_issues_a_hardened_session_cookie_and_returns_the_current_user()
    {
        using var client = NewClient();
        await RegisterAsync(client, "cse-221-001");

        var response = await LoginAsync(client, "  CSE-221-001 ");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("cse-221-001", (await ReadJsonAsync(response)).GetProperty("studentId").GetString());

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith(SecurityServiceCollectionExtensions.AuthCookieName + "=", StringComparison.Ordinal));
        var attributes = cookie.ToLowerInvariant();
        Assert.Contains("secure", attributes);
        Assert.Contains("httponly", attributes);
        Assert.Contains("samesite=lax", attributes);
        Assert.Contains("path=/", attributes);
        Assert.DoesNotContain("domain=", attributes);
        Assert.DoesNotContain("expires=", attributes);
    }

    [Fact]
    public async Task Current_user_endpoint_returns_the_signed_in_student()
    {
        using var client = await SignedInStudentAsync();

        var response = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal(("Anika Rahman", "221-15-001", "52", "CSE", "Approved"), (
            body.GetProperty("fullName").GetString(),
            body.GetProperty("studentId").GetString(),
            body.GetProperty("batch").GetString(),
            body.GetProperty("department").GetString(),
            body.GetProperty("approvalStatus").GetString()));
        Assert.Equal(JsonValueKind.Null, body.GetProperty("email").ValueKind);
        Assert.Equal([Roles.Student], body.GetProperty("roles").EnumerateArray().Select(r => r.GetString()));
        Assert.False(body.TryGetProperty("passwordHash", out _));
    }

    [Fact]
    public async Task Wrong_password_and_unknown_identifier_get_the_same_generic_response()
    {
        using var client = NewClient();
        await RegisterAsync(client, "221-15-001");

        var wrongPassword = await LoginAsync(client, "221-15-001", "Wr0ng!Password");
        var unknownEmail = await LoginAsync(client, "221-15-999");

        Assert.Equal(HttpStatusCode.Unauthorized, wrongPassword.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknownEmail.StatusCode);
        Assert.Equal((await ReadJsonAsync(wrongPassword)).GetProperty("title").GetString(), (await ReadJsonAsync(unknownEmail)).GetProperty("title").GetString());
        Assert.False(wrongPassword.Headers.Contains("Set-Cookie") && wrongPassword.Headers.GetValues("Set-Cookie").Any(c => c.StartsWith(SecurityServiceCollectionExtensions.AuthCookieName, StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Repeated_failures_lock_the_account()
    {
        using var client = NewClient();
        await RegisterAsync(client, "221-15-001");

        for (var attempt = 0; attempt < 5; attempt++)
        {
            await LoginAsync(client, "221-15-001", "Wr0ng!Password");
        }

        var correctPassword = await LoginAsync(client, "221-15-001");

        Assert.Equal(HttpStatusCode.Unauthorized, correctPassword.StatusCode);
    }

    [Fact]
    public async Task Five_failures_by_student_id_or_email_lock_the_account_for_fifteen_minutes()
    {
        var student = await RegisteredStudentAsync("221-15-002");
        student.Client.Dispose();
        (await SignedInOrganizerAsync("lockout@kyau.test")).Dispose();

        Guid organizerId;
        await using (var scope = Fixture.Factory.Services.CreateAsyncScope())
        {
            organizerId = (await scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>().FindByEmailAsync("lockout@kyau.test"))!.Id;
        }

        foreach (var (identifier, userId) in new[] { ("221-15-002", student.Id), ("lockout@kyau.test", organizerId) })
        {
            for (var attempt = 0; attempt < 5; attempt++)
            {
                Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), identifier, "Wr0ng!Password")).StatusCode);
            }

            Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), identifier)).StatusCode);
            await using var scope = Fixture.Factory.Services.CreateAsyncScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var lockoutEnd = await users.GetLockoutEndDateAsync((await users.FindByIdAsync(userId.ToString()))!);
            Assert.NotNull(lockoutEnd);
            Assert.InRange(lockoutEnd.Value - DateTimeOffset.UtcNow, TimeSpan.FromMinutes(14), TimeSpan.FromMinutes(15).Add(TimeSpan.FromSeconds(5)));
        }
    }

    [Fact]
    public async Task Existing_student_account_with_an_email_and_an_older_password_signs_in_with_the_student_id_only()
    {
        const string email = "legacy@kyau.test";
        const string legacyPassword = "Old1!";
        await using (var scope = Fixture.Factory.Services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = new ApplicationUser
            {
                Id = Guid.CreateVersion7(),
                UserName = email,
                Email = email,
                FullName = "Legacy Student",
                StudentId = "221-15-050",
                NormalizedStudentId = "221-15-050"
            };
            user.PasswordHash = users.PasswordHasher.HashPassword(user, legacyPassword);
            Assert.True((await users.CreateAsync(user)).Succeeded);
            Assert.True((await users.AddToRoleAsync(user, Roles.Student)).Succeeded);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), email, legacyPassword)).StatusCode);
        var response = await LoginAsync(NewClient(), "221-15-050", legacyPassword);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Approved", (await ReadJsonAsync(response)).GetProperty("approvalStatus").GetString());
    }

    [Fact]
    public async Task Organizers_sign_in_with_their_email_and_the_role_is_checked()
    {
        using var organizer = await SignedInOrganizerAsync("organizer@kyau.test");
        var me = await ReadJsonAsync(await organizer.GetAsync("/api/auth/me"));

        Assert.Equal("organizer@kyau.test", me.GetProperty("email").GetString());
        Assert.Equal(JsonValueKind.Null, me.GetProperty("approvalStatus").ValueKind);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), "ORGANIZER@kyau.test", "Wr0ng!Password")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "  ORGANIZER@kyau.test ")).StatusCode);
    }

    [Fact]
    public async Task Pending_students_can_sign_in_and_see_their_status()
    {
        using var client = await SignedInStudentAsync(approved: false);

        var me = await ReadJsonAsync(await client.GetAsync("/api/auth/me"));

        Assert.Equal("Pending", me.GetProperty("approvalStatus").GetString());
    }

    [Fact]
    public async Task Login_request_is_validated()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/login", new { identifier = "" });

        Assert.Equal(["Identifier", "Password"], (await ErrorKeysAsync(response)).Order());
    }

    [Fact]
    public async Task Logout_ends_the_session()
    {
        using var client = await SignedInStudentAsync();

        var logout = await PostAsync(client, "/api/auth/logout");
        var me = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }

    [Fact]
    public async Task Anonymous_current_user_request_gets_401_problem_details_not_a_redirect()
    {
        using var client = NewClient();

        var response = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(response.Headers.Location);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }
}
