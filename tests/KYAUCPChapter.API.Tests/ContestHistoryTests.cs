using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class ContestHistoryTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string History = "/api/me/contest-history";

    [Fact]
    public async Task Student_sees_every_contest_they_joined_with_team_context_and_final_result()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var running = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id]);
        var finished = await SeedContestAsync(Stage.Ended, team: (bashir.Id, [anika.Id]));
        await SeedContestAsync(Stage.Ended, individuals: [bashir.Id]);
        DateTime startsAt;
        await using (var db = Fixture.Database.CreateContext())
        {
            startsAt = await db.Contests.Where(c => c.Id == finished.ContestId).Select(c => c.Schedule.StartsAt).SingleAsync();
        }

        await SeedSubmissionAsync(finished.ContestId, anika.Id, startsAt.AddMinutes(42), s => s.Complete(Verdict.Accepted, 10, 1024, startsAt.AddMinutes(43)));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finished.ContestId}/finalize")).StatusCode);

        var items = (await ReadJsonAsync(await anika.Client.GetAsync(History))).EnumerateArray().ToList();

        Assert.Equal([running.ContestId, finished.ContestId], items.Select(i => i.GetProperty("contestId").GetGuid()));
        Assert.Equal(("Running", "Individual", JsonValueKind.Null, JsonValueKind.Null), (Text(items[0], "phase"), Text(items[0], "mode"), items[0].GetProperty("team").ValueKind, items[0].GetProperty("result").ValueKind));
        Assert.Equal(("Finalized", "Team"), (Text(items[1], "phase"), Text(items[1], "mode")));
        var team = items[1].GetProperty("team");
        Assert.Equal(("Seeded Team", "Bashir Ahmed, Anika Rahman"), (Text(team, "name"), string.Join(", ", team.GetProperty("members").EnumerateArray().Select(m => m.GetString()))));
        var result = items[1].GetProperty("result");
        Assert.Equal((1, 1, 1, 42), (result.GetProperty("rank").GetInt32(), result.GetProperty("participants").GetInt32(), result.GetProperty("solvedCount").GetInt32(), result.GetProperty("totalPenalty").GetInt32()));
    }

    [Fact]
    public async Task History_is_personal_and_for_students_only()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var other = await StudentAsync("221-15-002");
        await SeedContestAsync(Stage.Running, individuals: [other.Id]);

        Assert.Empty((await ReadJsonAsync(await student.Client.GetAsync(History))).EnumerateArray());
        Assert.Equal(HttpStatusCode.Forbidden, (await organizer.GetAsync(History)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().GetAsync(History)).StatusCode);
    }

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
