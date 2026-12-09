using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class LiveOperationsTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private static string Live(Guid contestId) => $"/api/organizer/contests/{contestId}/live";

    [Fact]
    public async Task Summarizes_the_queue_participants_problems_and_pace_of_a_running_contest()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var cheater = await StudentAsync("221-15-003", "Cheater Student");
        var idle = (await StudentAsync("221-15-004", "Idle Student")).Id;
        var seeded = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id, cheater.Id, idle]);
        var startsAt = Now.AddHours(-1);
        await SeedSubmissionAsync(seeded.ContestId, cheater.Id, startsAt.AddMinutes(2), s => s.Complete(Verdict.Accepted, 5, 1024, Now));
        await SeedSubmissionAsync(seeded.ContestId, bashir.Id, startsAt.AddMinutes(5), s => s.Complete(Verdict.WrongAnswer, 5, 1024, Now));
        await SeedSubmissionAsync(seeded.ContestId, anika.Id, startsAt.AddMinutes(10).AddSeconds(30), s => s.Complete(Verdict.Accepted, 5, 1024, startsAt.AddMinutes(11)));
        await SeedSubmissionAsync(seeded.ContestId, bashir.Id, startsAt.AddMinutes(30), s => s.Fail("Judge0 returned HTTP 503"));
        await SeedSubmissionAsync(seeded.ContestId, bashir.Id, startsAt.AddMinutes(59));
        var cheaterRegistration = (await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{seeded.ContestId}/participants?search=cheater")))[0].GetProperty("registrationId").GetGuid();
        await PostAsync(organizer, $"/api/organizer/contests/{seeded.ContestId}/participants/{cheaterRegistration}/disqualify", new { reason = "Copied a solution" });

        var response = await organizer.GetAsync(Live(seeded.ContestId));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var live = await ReadJsonAsync(response);

        Assert.Equal("Running", live.GetProperty("phase").GetString());
        var participants = live.GetProperty("participants");
        Assert.Equal((4, 3, 1), (participants.GetProperty("registered").GetInt32(), participants.GetProperty("active").GetInt32(), participants.GetProperty("disqualified").GetInt32()));

        var queue = live.GetProperty("queue");
        Assert.Equal((1, 0, 0, 1, 3), (queue.GetProperty("pending").GetInt32(), queue.GetProperty("processing").GetInt32(), queue.GetProperty("awaitingRemoteVerdict").GetInt32(), queue.GetProperty("failed").GetInt32(), queue.GetProperty("completed").GetInt32()));
        Assert.InRange((queue.GetProperty("oldestWaitingAt").GetDateTime().ToUniversalTime() - startsAt.AddMinutes(59)).Duration(), TimeSpan.Zero, TimeSpan.FromSeconds(1));

        var problem = Assert.Single(live.GetProperty("problems").EnumerateArray());
        Assert.Equal(("A", 5, 3, 2, 2), (problem.GetProperty("label").GetString(), problem.GetProperty("attempts").GetInt32(), problem.GetProperty("judged").GetInt32(), problem.GetProperty("accepted").GetInt32(), problem.GetProperty("solvedBy").GetInt32()));
        var first = problem.GetProperty("firstSolve");
        Assert.Equal(("Anika Rahman", 10), (first.GetProperty("name").GetString(), first.GetProperty("minute").GetInt32()));

        Assert.Equal(10, live.GetProperty("bucketMinutes").GetInt32());
        var timeline = live.GetProperty("timeline").EnumerateArray().Select(b => (b.GetProperty("startMinute").GetInt32(), b.GetProperty("accepted").GetInt32(), b.GetProperty("other").GetInt32())).ToList();
        Assert.InRange(timeline.Count, 6, 7);
        Assert.Equal([(0, 1, 1), (10, 1, 0), (20, 0, 0), (30, 0, 1), (40, 0, 0), (50, 0, 1)], timeline.Take(6));
        Assert.DoesNotContain("@kyau.test", live.GetRawText());
    }

    [Fact]
    public async Task Lists_active_participants_who_have_not_opened_the_contest()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var cheater = await StudentAsync("221-15-003", "Cheater Student");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id, cheater.Id]);
        var cheaterRegistration = (await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{seeded.ContestId}/participants?search=cheater")))[0].GetProperty("registrationId").GetGuid();
        await PostAsync(organizer, $"/api/organizer/contests/{seeded.ContestId}/participants/{cheaterRegistration}/disqualify", new { reason = "Copied a solution" });
        await PostAsync(anika.Client, $"/api/contests/{seeded.ContestId}/signals", new { kind = "FullscreenExit" });

        Assert.Equal(["Anika Rahman", "Bashir Ahmed"], NotArrived(await ReadJsonAsync(await organizer.GetAsync(Live(seeded.ContestId)))));

        await PostAsync(anika.Client, $"/api/contests/{seeded.ContestId}/signals", new { kind = "ContestOpened" });

        Assert.Equal(["Bashir Ahmed"], NotArrived(await ReadJsonAsync(await organizer.GetAsync(Live(seeded.ContestId)))));
    }

    [Fact]
    public async Task A_team_arrives_when_any_member_opens_the_contest()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-001", "Leader Student");
        var member = await StudentAsync("221-15-002", "Member Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, [member.Id]));

        var before = Assert.Single((await ReadJsonAsync(await organizer.GetAsync(Live(seeded.ContestId)))).GetProperty("notArrived").EnumerateArray());
        Assert.Equal("Seeded Team", before.GetProperty("name").GetString());
        Assert.Equal(["Leader Student", "Member Student"], before.GetProperty("members").EnumerateArray().Select(m => m.GetString()!));

        await PostAsync(member.Client, $"/api/contests/{seeded.ContestId}/signals", new { kind = "ContestOpened" });

        Assert.Empty(NotArrived(await ReadJsonAsync(await organizer.GetAsync(Live(seeded.ContestId)))));
    }

    [Fact]
    public async Task No_one_is_listed_before_the_contest_starts()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var seeded = await SeedContestAsync(Stage.BeforeStart, individuals: [anika.Id]);

        Assert.Empty(NotArrived(await ReadJsonAsync(await organizer.GetAsync(Live(seeded.ContestId)))));
    }

    private static string[] NotArrived(JsonElement live) => [.. live.GetProperty("notArrived").EnumerateArray().Select(p => p.GetProperty("name").GetString()!)];

    [Fact]
    public async Task Is_for_organizers_and_skips_drafts()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var running = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var draft = await SeedContestAsync(Stage.Draft);
        var upcoming = await SeedContestAsync(Stage.BeforeStart);

        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync(Live(running.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync(Live(draft.ContestId))).StatusCode);
        var before = await ReadJsonAsync(await organizer.GetAsync(Live(upcoming.ContestId)));
        Assert.Equal(("Published", 0), (before.GetProperty("phase").GetString(), before.GetProperty("timeline").GetArrayLength()));
        Assert.Equal(JsonValueKind.Null, before.GetProperty("queue").GetProperty("oldestWaitingAt").ValueKind);
    }
}
