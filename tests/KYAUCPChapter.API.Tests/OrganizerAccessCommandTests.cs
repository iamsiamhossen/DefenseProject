using System.Net;
using KYAUCPChapter.API.Auth;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerAccessCommandTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Email = "organizer@kyau.test";
    private const string Other = "second@kyau.test";

    [Fact]
    public async Task Removing_an_organizer_blocks_sign_in_and_hides_them_from_the_team()
    {
        var remaining = await SignedInOrganizerAsync(Email);
        await SignedInOrganizerAsync(Other);

        var (exitCode, output) = await RunAsync(["--email", Other.ToUpperInvariant()], restore: false);

        Assert.Equal(0, exitCode);
        Assert.Contains($"Organizer {Other} removed.", output);
        Assert.Contains($"restore-organizer --email {Other}", output);
        Assert.Equal(HttpStatusCode.Forbidden, (await LoginAsync(NewClient(), Other)).StatusCode);
        var team = await ReadJsonAsync(await remaining.GetAsync("/api/organizer/team"));
        Assert.Equal([Email], team.EnumerateArray().Select(o => o.GetProperty("email").GetString()));
    }

    [Fact]
    public async Task Restoring_lets_the_organizer_sign_in_again_with_the_same_password()
    {
        var remaining = await SignedInOrganizerAsync(Email);
        await SignedInOrganizerAsync(Other);
        await RunAsync(["--email", Other], restore: false);

        var (exitCode, output) = await RunAsync(["--email", Other], restore: true);

        Assert.Equal(0, exitCode);
        Assert.Contains($"Organizer {Other} restored.", output);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), Other)).StatusCode);
        Assert.Equal(2, (await ReadJsonAsync(await remaining.GetAsync("/api/organizer/team"))).GetArrayLength());
    }

    [Fact]
    public async Task The_last_active_organizer_cannot_be_removed()
    {
        await SignedInOrganizerAsync(Email);
        await SignedInOrganizerAsync(Other);
        await RunAsync(["--email", Other], restore: false);

        var (exitCode, output) = await RunAsync(["--email", Email], restore: false);

        Assert.Equal(1, exitCode);
        Assert.Contains("This is the only active organizer.", output);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), Email)).StatusCode);
    }

    [Fact]
    public async Task Repeats_unknown_emails_and_students_are_refused()
    {
        await SignedInOrganizerAsync(Email);
        await SignedInOrganizerAsync(Other);
        await RegisteredStudentAsync("221-15-001");
        await RunAsync(["--email", Other], restore: false);

        var (again, againOutput) = await RunAsync(["--email", Other], restore: false);
        var (active, activeOutput) = await RunAsync(["--email", Email], restore: true);
        var (unknown, unknownOutput) = await RunAsync(["--email", "nobody@kyau.test"], restore: false);
        var (student, studentOutput) = await RunAsync(["--email", "221-15-001"], restore: false);

        Assert.Equal((1, 1, 1, 1), (again, active, unknown, student));
        Assert.Contains("already removed", againOutput);
        Assert.Contains("is active, not removed", activeOutput);
        Assert.Contains("No organizer account uses this email.", unknownOutput);
        Assert.Contains("No organizer account uses this email.", studentOutput);
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(NewClient(), "221-15-001")).StatusCode);
    }

    [Fact]
    public async Task A_missing_email_shows_the_usage()
    {
        Assert.Contains("Usage: remove-organizer --email <email>", (await RunAsync([], restore: false)).Output);
        Assert.Contains("Usage: restore-organizer --email <email>", (await RunAsync([], restore: true)).Output);
    }

    private async Task<(int ExitCode, string Output)> RunAsync(string[] args, bool restore)
    {
        using var output = new StringWriter();
        var exitCode = await OrganizerAccessCommand.RunAsync(Fixture.Factory.Services, args, restore, output);
        return (exitCode, output.ToString());
    }
}
