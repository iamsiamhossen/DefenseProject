using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class LeaderboardTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Ranks_students_by_solved_then_penalty_across_finalized_contests()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var chaity = await StudentAsync("221-15-003", "Chaity Das");

        var individual = await SeedContestAsync(Stage.Ended, individuals: [anika.Id, bashir.Id]);
        await SolveAsync(individual.ContestId, anika.Id, minute: 30);
        await FinalizeAsync(organizer, individual.ContestId);

        var team = await SeedContestAsync(Stage.Ended, team: (bashir.Id, [chaity.Id]));
        await SolveAsync(team.ContestId, chaity.Id, minute: 10);
        await FinalizeAsync(organizer, team.ContestId);

        var unfinalized = await SeedContestAsync(Stage.Ended, individuals: [anika.Id]);
        await SolveAsync(unfinalized.ContestId, anika.Id, minute: 1);

        var board = await ReadJsonAsync(await bashir.Client.GetAsync("/api/leaderboard"));

        Assert.Equal(2, board.GetProperty("finalizedContests").GetInt32());
        Assert.Equal(
            [(1, "Bashir Ahmed", 2, 1, 10, true), (1, "Chaity Das", 1, 1, 10, false), (3, "Anika Rahman", 1, 1, 30, false)],
            Rows(board));
        Assert.Equal(
            [(1, "Bashir Ahmed", 2, 1, 10, false), (1, "Chaity Das", 1, 1, 10, false), (3, "Anika Rahman", 1, 1, 30, false)],
            Rows(await ReadJsonAsync(await NewClient().GetAsync("/api/leaderboard"))));
    }

    [Fact]
    public async Task Leaderboard_is_empty_until_results_are_published()
    {
        var board = await ReadJsonAsync(await NewClient().GetAsync("/api/leaderboard"));

        Assert.Equal((0, 0), (board.GetProperty("finalizedContests").GetInt32(), board.GetProperty("rows").GetArrayLength()));
    }

    private static (int, string?, int, int, int, bool)[] Rows(JsonElement board) =>
        [.. board.GetProperty("rows").EnumerateArray().Select(r => (
            r.GetProperty("rank").GetInt32(), r.GetProperty("name").GetString(), r.GetProperty("contests").GetInt32(),
            r.GetProperty("solvedCount").GetInt32(), r.GetProperty("totalPenalty").GetInt32(), r.GetProperty("isMine").GetBoolean()))];

    private async Task SolveAsync(Guid contestId, Guid studentId, int minute)
    {
        DateTime startsAt;
        await using (var db = Fixture.Database.CreateContext())
        {
            startsAt = await db.Contests.Where(c => c.Id == contestId).Select(c => c.Schedule.StartsAt).SingleAsync();
        }

        await SeedSubmissionAsync(contestId, studentId, startsAt.AddMinutes(minute), s => s.Complete(Verdict.Accepted, 5, 1024, startsAt.AddMinutes(minute + 1)));
    }

    private static async Task FinalizeAsync(HttpClient organizer, Guid contestId) =>
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{contestId}/finalize")).StatusCode);
}
