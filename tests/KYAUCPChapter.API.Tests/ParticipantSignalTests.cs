using System.Net;
using System.Text.Json;

namespace KYAUCPChapter.API.Tests;

public sealed class ParticipantSignalTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private static string Signals(Guid contestId) => $"{Contest(contestId)}/signals";

    private static async Task<JsonElement> RecordAsync(HttpClient client, Guid contestId, string kind)
    {
        var response = await PostAsync(client, Signals(contestId), new { kind });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("id");
    }

    [Fact]
    public async Task Participants_report_signals_that_organizers_see_per_participant()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var outsider = await StudentAsync("221-15-002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);

        foreach (var kind in new[] { "FullscreenExit", "FullscreenExit", "FullscreenExit", "ExternalPaste", "ExternalPaste" })
        {
            Assert.Equal(JsonValueKind.String, (await RecordAsync(anika.Client, running.ContestId, kind)).ValueKind);
        }

        Assert.Equal(JsonValueKind.Null, (await RecordAsync(outsider.Client, running.ContestId, "ExternalPaste")).ValueKind);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(anika.Client, Signals(running.ContestId), new { kind = "Away" })).StatusCode);

        var participant = Assert.Single((await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{running.ContestId}/participants"))).EnumerateArray());
        var signals = participant.GetProperty("signals");
        Assert.Equal((3, 2, 0), (signals.GetProperty("fullscreenExits").GetInt32(), signals.GetProperty("externalPastes").GetInt32(), signals.GetProperty("windowLeaves").GetInt32()));
    }

    [Fact]
    public async Task Opening_the_contest_is_recorded_once_per_person_and_is_never_a_fair_play_signal()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);

        var first = await RecordAsync(anika.Client, running.ContestId, "ContestOpened");
        var again = await RecordAsync(anika.Client, running.ContestId, "ContestOpened");

        Assert.Equal(first.GetGuid(), again.GetGuid());
        var participant = Assert.Single((await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{running.ContestId}/participants"))).EnumerateArray());
        var signals = participant.GetProperty("signals");
        Assert.Equal(
            (0, 0, 0, 0, false),
            (signals.GetProperty("fullscreenExits").GetInt32(), signals.GetProperty("externalPastes").GetInt32(), signals.GetProperty("windowLeaves").GetInt32(),
                signals.GetProperty("windowAwaySeconds").GetInt32(), signals.GetProperty("awayNow").GetBoolean()));
        Assert.DoesNotContain("ContestOpened", participant.GetRawText(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task A_window_leave_shows_immediately_and_is_timed_by_the_server_when_it_ends()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id]);
        var participants = $"/api/organizer/contests/{running.ContestId}/participants";
        JsonElement SignalsOf(JsonElement list, string name) =>
            list.EnumerateArray().Single(p => p.GetProperty("name").GetString() == name).GetProperty("signals");

        var id = (await RecordAsync(anika.Client, running.ContestId, "WindowLeave")).GetGuid();

        var whileAway = SignalsOf(await ReadJsonAsync(await organizer.GetAsync(participants)), "Anika Rahman");
        Assert.Equal((1, true), (whileAway.GetProperty("windowLeaves").GetInt32(), whileAway.GetProperty("awayNow").GetBoolean()));
        Assert.True(whileAway.GetProperty("windowAwaySeconds").GetInt32() >= 3);

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(bashir.Client, $"{Signals(running.ContestId)}/{id}/end")).StatusCode);
        Assert.True(SignalsOf(await ReadJsonAsync(await organizer.GetAsync(participants)), "Anika Rahman").GetProperty("awayNow").GetBoolean());

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(anika.Client, $"{Signals(running.ContestId)}/{id}/end")).StatusCode);
        var back = SignalsOf(await ReadJsonAsync(await organizer.GetAsync(participants)), "Anika Rahman");
        Assert.Equal((1, false), (back.GetProperty("windowLeaves").GetInt32(), back.GetProperty("awayNow").GetBoolean()));
        Assert.InRange(back.GetProperty("windowAwaySeconds").GetInt32(), 3, 60);
    }

    [Fact]
    public async Task Nothing_is_recorded_outside_a_running_contest_and_only_students_report()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var upcoming = await SeedContestAsync(Stage.BeforeStart, individuals: [anika.Id]);
        using var visitor = NewClient();

        Assert.Equal(JsonValueKind.Null, (await RecordAsync(anika.Client, upcoming.ContestId, "ExternalPaste")).ValueKind);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(anika.Client, Signals(upcoming.ContestId), new { kind = "Typing" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(organizer, Signals(upcoming.ContestId), new { kind = "ExternalPaste" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(visitor, Signals(upcoming.ContestId), new { kind = "ExternalPaste" })).StatusCode);

        var participant = Assert.Single((await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{upcoming.ContestId}/participants"))).EnumerateArray());
        Assert.Equal(0, participant.GetProperty("signals").GetProperty("externalPastes").GetInt32());
    }
}
