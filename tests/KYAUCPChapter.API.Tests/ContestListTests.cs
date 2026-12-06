namespace KYAUCPChapter.API.Tests;

public sealed class ContestListTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Contest_lists_count_problems_and_participants()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001");
        var bashir = await StudentAsync("221-15-002");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id]);
        var empty = await SeedContestAsync(Stage.BeforeStart);

        var publicList = (await ReadJsonAsync(await NewClient().GetAsync("/api/contests"))).EnumerateArray().ToDictionary(c => c.GetProperty("id").GetGuid());
        var organizerList = (await ReadJsonAsync(await organizer.GetAsync("/api/organizer/contests"))).EnumerateArray().ToDictionary(c => c.GetProperty("id").GetGuid());

        Assert.Equal((1, 2), Counts(publicList[running.ContestId]));
        Assert.Equal((1, 0), Counts(publicList[empty.ContestId]));
        Assert.Equal((2, 2), Counts(organizerList[running.ContestId]));
    }

    private static (int, int) Counts(System.Text.Json.JsonElement contest) =>
        (contest.GetProperty("problemCount").GetInt32(), contest.GetProperty("participantCount").GetInt32());
}
