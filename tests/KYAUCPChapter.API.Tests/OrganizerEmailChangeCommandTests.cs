using System.Net;
using KYAUCPChapter.API.Auth;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerEmailChangeCommandTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Email = "organizer@kyau.test";
    private const string NewEmail = "tanvir.ahmed@kyau.test";

    [Fact]
    public async Task Command_changes_the_sign_in_email()
    {
        await SignedInOrganizerAsync(Email);

        var (exitCode, output) = await RunAsync(["--email", Email.ToUpperInvariant(), "--new-email", $"  {NewEmail} "]);

        Assert.Equal(0, exitCode);
        Assert.Contains($"Email changed to {NewEmail}.", output);
        Assert.Equal(HttpStatusCode.Unauthorized, (await LoginAsync(NewClient(), Email)).StatusCode);
        var login = await LoginAsync(NewClient(), NewEmail);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(NewEmail, (await ReadJsonAsync(login)).GetProperty("email").GetString());
    }

    [Fact]
    public async Task An_email_used_by_another_organizer_is_refused()
    {
        await SignedInOrganizerAsync(Email);
        await SignedInOrganizerAsync(NewEmail);

        var (exitCode, output) = await RunAsync(["--email", Email, "--new-email", NewEmail.ToUpperInvariant()]);

        Assert.Equal(1, exitCode);
        Assert.Contains("is already taken", output);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), Email)).StatusCode);
    }

    [Fact]
    public async Task Unknown_organizers_are_refused()
    {
        var (exitCode, output) = await RunAsync(["--email", "nobody@kyau.test", "--new-email", NewEmail]);

        Assert.Equal(1, exitCode);
        Assert.Contains("No organizer account uses this email.", output);
    }

    [Theory]
    [InlineData("--email", Email)]
    [InlineData("--email", Email, "--new-email", "not-an-email")]
    [InlineData("--new-email", NewEmail)]
    public async Task Missing_or_invalid_emails_show_the_usage(params string[] args)
    {
        var (exitCode, output) = await RunAsync(args);

        Assert.Equal(2, exitCode);
        Assert.Contains("Usage: change-organizer-email --email <current email> --new-email <new email>", output);
    }

    private async Task<(int ExitCode, string Output)> RunAsync(string[] args)
    {
        using var output = new StringWriter();
        var exitCode = await ChangeOrganizerEmailCommand.RunAsync(Fixture.Factory.Services, args, output);
        return (exitCode, output.ToString());
    }
}
