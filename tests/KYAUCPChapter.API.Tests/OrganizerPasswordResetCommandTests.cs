using System.Net;
using KYAUCPChapter.API.Auth;
using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerPasswordResetCommandTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Email = "organizer@kyau.test";
    private const string NewPassword = "NewPass2026";

    [Fact]
    public async Task Command_sets_a_new_password_and_clears_the_lockout()
    {
        await SignedInOrganizerAsync(Email);
        await LockOutAsync();

        var (exitCode, output) = await RunAsync(["--email", Email.ToUpperInvariant()], NewPassword, NewPassword);

        Assert.Equal(0, exitCode);
        Assert.Contains($"Password reset for {Email}.", output);
        Assert.DoesNotContain(NewPassword, output);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), Email)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), Email, NewPassword)).StatusCode);
    }

    [Fact]
    public async Task Unknown_emails_are_refused_and_change_nothing()
    {
        await RegisteredStudentAsync("221-15-001");

        var (unknown, unknownOutput) = await RunAsync(["--email", "nobody@kyau.test"], NewPassword, NewPassword);

        Assert.Equal(1, unknown);
        Assert.Contains("No organizer account uses this email.", unknownOutput);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);
    }

    [Fact]
    public async Task Mismatched_or_weak_passwords_change_nothing()
    {
        await SignedInOrganizerAsync(Email);

        Assert.Equal(2, (await RunAsync(["--email", Email], NewPassword, "Different2026")).ExitCode);
        var (weak, weakOutput) = await RunAsync(["--email", Email], "short", "short");

        Assert.Equal(1, weak);
        Assert.Contains("Passwords must", weakOutput);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), Email)).StatusCode);
    }

    [Fact]
    public async Task A_missing_email_shows_the_usage()
    {
        var (exitCode, output) = await RunAsync([], NewPassword, NewPassword);

        Assert.Equal(2, exitCode);
        Assert.Contains("Usage: reset-organizer-password --email <email>", output);
    }

    private async Task LockOutAsync()
    {
        await using var scope = Fixture.Factory.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var organizer = (await users.FindByEmailAsync(Email))!;
        await users.SetLockoutEndDateAsync(organizer, DateTimeOffset.UtcNow.AddHours(1));
    }

    private async Task<(int ExitCode, string Output)> RunAsync(string[] args, params string[] secrets)
    {
        var answers = new Queue<string>(secrets);
        using var output = new StringWriter();
        var exitCode = await ResetOrganizerPasswordCommand.RunAsync(Fixture.Factory.Services, args, _ => answers.Count > 0 ? answers.Dequeue() : null, output);
        return (exitCode, output.ToString());
    }
}
