using System.Net;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerOverviewTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Overview = "/api/organizer/overview";

    [Fact]
    public async Task Summarizes_what_needs_an_organizer()
    {
        using var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        await RegisteredStudentAsync("221-15-003", "Pending One", approved: false);
        await RegisteredStudentAsync("221-15-004", "Pending Two", approved: false);
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id]);
        await SeedContestAsync(Stage.Ended);
        await SeedContestAsync(Stage.BeforeStart);
        await SeedSubmissionAsync(running.ContestId, anika.Id, Now.AddMinutes(-5), s => s.Fail("Judge0 returned an internal error."));

        Assert.Equal(HttpStatusCode.Created, (await PostAsync(anika.Client, $"{Contest(running.ContestId)}/clarifications", new { question = "Can n be zero?" })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(bashir.Client, $"{Contest(running.ContestId)}/clarifications", new { question = "Is output case-sensitive?" })).StatusCode);

        var overview = await ReadJsonAsync(await organizer.GetAsync(Overview));

        Assert.Equal(2, overview.GetProperty("pendingStudents").GetInt32());
        Assert.False(overview.TryGetProperty("runningContests", out _));
        var clarifications = Assert.Single(overview.GetProperty("openClarifications").EnumerateArray());
        Assert.Equal((running.ContestId, 2), (clarifications.GetProperty("contestId").GetGuid(), clarifications.GetProperty("open").GetInt32()));
        Assert.Equal(1, overview.GetProperty("judge").GetProperty("failed").GetInt32());
    }

    [Fact]
    public async Task Only_organizers_can_read_it()
    {
        using var visitor = NewClient();
        var student = await SignedInStudentAsync();

        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync(Overview)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync(Overview)).StatusCode);
    }
}
