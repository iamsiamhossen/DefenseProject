using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class JudgingMonitorTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Monitor = "/api/organizer/judging";

    [Fact]
    public async Task Shows_the_queue_and_the_latest_submissions_across_all_contests()
    {
        using var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var individual = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        var team = await SeedContestAsync(Stage.Running, team: (bashir.Id, []));
        var judgedAt = Now.AddMinutes(-19);

        await SeedSubmissionAsync(individual.ContestId, anika.Id, Now.AddMinutes(-40));
        await SeedSubmissionAsync(individual.ContestId, anika.Id, Now.AddMinutes(-30), s => s.Fail("Judge0 returned an internal error."));
        await SeedSubmissionAsync(team.ContestId, bashir.Id, Now.AddMinutes(-20), s => s.Complete(Verdict.Accepted, 5, 1024, judgedAt));

        var monitor = await ReadJsonAsync(await organizer.GetAsync(Monitor));

        var queue = monitor.GetProperty("queue");
        Assert.Equal(
            (false, 1, 0, 0, 1),
            (queue.GetProperty("judge0Configured").GetBoolean(), queue.GetProperty("pending").GetInt32(), queue.GetProperty("processing").GetInt32(),
                queue.GetProperty("awaitingRemoteVerdict").GetInt32(), queue.GetProperty("failed").GetInt32()));
        Assert.Equal(Now.AddMinutes(-40), queue.GetProperty("oldestWaitingAt").GetDateTime().ToUniversalTime(), TimeSpan.FromMilliseconds(1));
        Assert.Equal(judgedAt, queue.GetProperty("lastJudgedAt").GetDateTime().ToUniversalTime(), TimeSpan.FromMilliseconds(1));

        var rows = monitor.GetProperty("submissions").EnumerateArray().ToList();
        Assert.Equal(
            [
                (team.ContestId.ToString(), "Seeded Team", "Completed", (string?)null),
                (individual.ContestId.ToString(), "Anika Rahman", "Failed", "Judge0 returned an internal error."),
                (individual.ContestId.ToString(), "Anika Rahman", "Pending", null),
            ],
            rows.Select(Row));
        Assert.Equal("Access Contest", rows[0].GetProperty("contestTitle").GetString());
        Assert.Equal("Accepted", rows[0].GetProperty("submission").GetProperty("verdict").GetString());
    }

    [Fact]
    public async Task Filters_by_status_and_is_only_for_organizers()
    {
        using var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var contest = await SeedContestAsync(Stage.Running, individuals: [anika.Id]);
        await SeedSubmissionAsync(contest.ContestId, anika.Id, Now.AddMinutes(-40));
        await SeedSubmissionAsync(contest.ContestId, anika.Id, Now.AddMinutes(-30), s => s.Fail("Timed out."));

        var failed = (await ReadJsonAsync(await organizer.GetAsync($"{Monitor}?status=Failed"))).GetProperty("submissions").EnumerateArray().ToList();
        Assert.Equal(["Failed"], failed.Select(r => r.GetProperty("submission").GetProperty("status").GetString()));

        Assert.Equal(HttpStatusCode.Forbidden, (await anika.Client.GetAsync(Monitor)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().GetAsync(Monitor)).StatusCode);
    }

    private static (string?, string?, string?, string?) Row(JsonElement row) => (
        row.GetProperty("contestId").GetString(),
        row.GetProperty("participant").GetString(),
        row.GetProperty("submission").GetProperty("status").GetString(),
        row.GetProperty("failureReason").GetString());
}
