using System.Net;
using System.Text.Json;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using KYAUCPChapter.Infrastructure.Persistence;

namespace KYAUCPChapter.API.Tests;

public sealed class StudentRegistrationTests(ApiFixture fixture) : ApiTest(fixture)
{
    [Fact]
    public async Task Registration_creates_a_pending_student_account_without_an_email()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/register", Registration(" 221-15-001 ", batch: " 52 ", department: " CSE "));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal(("221-15-001", "52", "CSE", "Pending"), (
            body.GetProperty("studentId").GetString(),
            body.GetProperty("batch").GetString(),
            body.GetProperty("department").GetString(),
            body.GetProperty("approvalStatus").GetString()));
        Assert.Equal(JsonValueKind.Null, body.GetProperty("email").ValueKind);
        Assert.Equal([Roles.Student], body.GetProperty("roles").EnumerateArray().Select(r => r.GetString()));

        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.SingleAsync();
        Assert.Equal(("Anika Rahman", "221-15-001", StudentApprovalStatus.Pending), (user.FullName, user.NormalizedStudentId, user.ApprovalStatus));
        Assert.Null(user.Email);
        Assert.NotEqual(ValidPassword, user.PasswordHash);
    }

    [Fact]
    public async Task Registration_does_not_sign_the_student_in()
    {
        using var client = NewClient();
        await RegisterAsync(client, "221-15-001");

        var me = await client.GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }

    [Fact]
    public async Task Registration_cannot_request_another_role_or_approve_itself()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/register", new
        {
            fullName = "Anika Rahman",
            studentId = "221-15-001",
            batch = "52",
            department = "CSE",
            password = ValidPassword,
            roles = new[] { Roles.Organizer },
            role = Roles.Organizer,
            approvalStatus = "Approved"
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal([Roles.Student], body.GetProperty("roles").EnumerateArray().Select(r => r.GetString()));
        Assert.Equal("Pending", body.GetProperty("approvalStatus").GetString());
    }

    [Fact]
    public async Task Student_id_must_be_unique_ignoring_case_and_surrounding_spaces()
    {
        using var client = NewClient();
        await RegisterAsync(client, "cse-221-001");

        var response = await RegisterAsync(client, "  CSE-221-001 ");

        Assert.Equal(["StudentId"], await ErrorKeysAsync(response));
    }

    [Fact]
    public async Task Student_id_cannot_contain_an_at_sign_so_it_never_looks_like_an_organizer_email()
    {
        using var client = NewClient();

        var response = await RegisterAsync(client, "anika@kyau");

        Assert.Equal(["StudentId"], await ErrorKeysAsync(response));
    }

    [Fact]
    public async Task Required_fields_are_validated()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/register", new { fullName = "  " });

        Assert.Equal(["Batch", "Department", "FullName", "Password", "StudentId"], (await ErrorKeysAsync(response)).Order());
    }

    [Fact]
    public async Task Recorded_field_lengths_are_enforced()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/register", Registration(
            studentId: new string('1', 51),
            fullName: new string('n', 201),
            batch: new string('b', 51),
            department: new string('d', 101)));

        Assert.Equal(["Batch", "Department", "FullName", "StudentId"], (await ErrorKeysAsync(response)).Order());
    }

    [Fact]
    public async Task Values_at_the_recorded_limits_are_accepted()
    {
        using var client = NewClient();

        var response = await PostAsync(client, "/api/auth/register", Registration(
            studentId: new string('1', 50),
            fullName: new string('n', 200),
            batch: new string('b', 50),
            department: new string('d', 100)));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    [Theory]
    [InlineData("Abcdef1", "Passwords must be at least 8 characters.")]
    [InlineData("Abcdefghijklm123", "Passwords must be at most 15 characters.")]
    [InlineData("abcdefg1", "Passwords must have at least one uppercase ('A'-'Z').")]
    [InlineData("ABCDEFG1", "Passwords must have at least one lowercase ('a'-'z').")]
    [InlineData("Abcdefgh", "Passwords must have at least one digit ('0'-'9').")]
    public async Task Passwords_outside_the_policy_are_rejected_with_the_reason(string password, string message)
    {
        using var client = NewClient();

        var response = await RegisterAsync(client, "221-15-001", password);

        Assert.Equal(["Password"], await ErrorKeysAsync(response));
        var messages = (await ReadJsonAsync(response)).GetProperty("errors").GetProperty("Password").EnumerateArray().Select(m => m.GetString());
        Assert.Contains(message, messages);
    }

    [Theory]
    [InlineData("Abcdef12")]
    [InlineData("Abcdefghijklm12")]
    [InlineData("kyau CP 2026")]
    public async Task Passwords_of_8_to_15_characters_with_upper_lower_and_digit_are_accepted(string password)
    {
        using var client = NewClient();

        var response = await RegisterAsync(client, "221-15-001", password);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(client, "221-15-001", password)).StatusCode);
    }

    [Fact]
    public async Task Failed_registration_leaves_no_account_behind()
    {
        using var client = NewClient();
        await RegisterAsync(client, "221-15-001", "weak");

        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        Assert.False(await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AnyAsync());
    }
}
