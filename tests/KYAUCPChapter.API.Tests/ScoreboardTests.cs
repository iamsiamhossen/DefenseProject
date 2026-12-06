using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class ScoreboardTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Public_board_hides_submissions_received_after_the_freeze_while_organizers_see_everything()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id], freezeAfterMinutes: 30);
        var startsAt = await StartsAtAsync(seeded.ContestId);
        await SeedSubmissionAsync(seeded.ContestId, anika.Id, startsAt.AddMinutes(10), Judge(Verdict.WrongAnswer));
        await SeedSubmissionAsync(seeded.ContestId, anika.Id, startsAt.AddMinutes(12).AddSeconds(59), Judge(Verdict.Accepted));
        await SeedSubmissionAsync(seeded.ContestId, bashir.Id, startsAt.AddMinutes(45), Judge(Verdict.Accepted));
        await SeedSubmissionAsync(seeded.ContestId, bashir.Id, startsAt.AddMinutes(20));

        var anonymous = await ReadJsonAsync(await NewClient().GetAsync(Scoreboard(seeded.ContestId)));

        Assert.Equal(("Running", true), (Text(anonymous, "phase"), anonymous.GetProperty("isPublicBoardFrozen").GetBoolean()));
        Assert.Equal(["A"], [.. anonymous.GetProperty("problems").EnumerateArray().Select(p => Text(p, "label"))]);
        Assert.Equal([(1, "Anika Rahman", 1, 32, false), (2, "Bashir Ahmed", 0, 0, false)], Rows(anonymous));
        var anikaCell = anonymous.GetProperty("rows")[0].GetProperty("problems")[0];
        Assert.Equal((true, 1, 12), (anikaCell.GetProperty("isSolved").GetBoolean(), anikaCell.GetProperty("penalizedAttempts").GetInt32(), anikaCell.GetProperty("solvedAtMinute").GetInt32()));

        var asBashir = await ReadJsonAsync(await bashir.Client.GetAsync(Scoreboard(seeded.ContestId)));
        Assert.Equal([(1, "Anika Rahman", 1, 32, false), (2, "Bashir Ahmed", 0, 0, true)], Rows(asBashir));

        var full = await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{seeded.ContestId}/scoreboard"));
        Assert.Equal(1, full.GetProperty("unresolvedSubmissions").GetInt32());
        Assert.Equal([(1, "Anika Rahman", 1, 32, false), (2, "Bashir Ahmed", 1, 45, false)], Rows(full.GetProperty("scoreboard")));
    }

    [Fact]
    public async Task Scoreboard_is_empty_before_the_start_and_hidden_for_drafts()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var published = await SeedContestAsync(Stage.BeforeStart, individuals: [student.Id]);
        var draft = await SeedContestAsync(Stage.Draft);

        var before = await ReadJsonAsync(await NewClient().GetAsync(Scoreboard(published.ContestId)));
        Assert.Equal(("Published", 0), (Text(before, "phase"), before.GetProperty("rows").GetArrayLength()));

        Assert.Equal(HttpStatusCode.NotFound, (await NewClient().GetAsync(Scoreboard(draft.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await NewClient().GetAsync(Scoreboard(Guid.NewGuid()))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await organizer.GetAsync($"/api/organizer/contests/{draft.ContestId}/scoreboard")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync($"/api/organizer/contests/{published.ContestId}/scoreboard")).StatusCode);
    }

    [Fact]
    public async Task Finalization_waits_for_every_submission_then_publishes_the_final_standings()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var idle = await StudentAsync("221-15-102", "Idle Student");
        var seeded = await SeedContestAsync(Stage.Ended, team: (leader.Id, []), freezeAfterMinutes: 240);
        await using (var db = Fixture.Database.CreateContext())
        {
            var contest = await db.Contests.SingleAsync(c => c.Id == seeded.ContestId);
            db.Teams.Add(Core.Domain.Teams.Team.Create(contest, "Idle Team", idle.Id, contest.Schedule.RegistrationOpensAt.AddMinutes(10)));
            await db.SaveChangesAsync();
            var idleTeam = await db.Teams.SingleAsync(t => t.Name == "Idle Team");
            db.ContestRegistrations.Add(Core.Domain.Registrations.ContestRegistration.ForTeam(contest, idleTeam, contest.Schedule.RegistrationOpensAt.AddMinutes(10)));
            await db.SaveChangesAsync();
        }

        var startsAt = await StartsAtAsync(seeded.ContestId);
        await SeedSubmissionAsync(seeded.ContestId, leader.Id, startsAt.AddMinutes(250), Judge(Verdict.Accepted));
        var failed = await SeedSubmissionAsync(seeded.ContestId, leader.Id, startsAt.AddMinutes(260), s => s.Fail("Judge0 unavailable."));
        var finalize = $"/api/organizer/contests/{seeded.ContestId}/finalize";

        var frozen = await ReadJsonAsync(await NewClient().GetAsync(Scoreboard(seeded.ContestId)));
        Assert.Equal(("Ended", true), (Text(frozen, "phase"), frozen.GetProperty("isPublicBoardFrozen").GetBoolean()));
        Assert.Equal([(1, "Idle Team", 0, 0, false), (1, "Seeded Team", 0, 0, false)], Rows(frozen));

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(leader.Client, finalize)).StatusCode);
        Assert.Equal("Every submission must be Completed or Cancelled before finalization.", await DetailAsync(await PostAsync(organizer, finalize)));

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"/api/organizer/contests/{seeded.ContestId}/submissions/{failed}/cancel", new { reason = "Judge0 outage" })).StatusCode);
        var finalized = await PostAsync(organizer, finalize);

        Assert.Equal(HttpStatusCode.OK, finalized.StatusCode);
        Assert.Equal("Finalized", Text((await ReadJsonAsync(finalized)).GetProperty("contest"), "phase"));
        await using (var db = Fixture.Database.CreateContext())
        {
            var standings = await db.FinalStandings.OrderBy(s => s.Rank).Select(s => new { s.Rank, s.DisplayName, s.SolvedCount, s.TotalPenalty }).ToListAsync();
            Assert.Equal([new { Rank = (int?)1, DisplayName = "Seeded Team", SolvedCount = 1, TotalPenalty = 250 }, new { Rank = (int?)2, DisplayName = "Idle Team", SolvedCount = 0, TotalPenalty = 0 }], standings);
        }

        var final = await ReadJsonAsync(await leader.Client.GetAsync(Scoreboard(seeded.ContestId)));
        Assert.Equal(("Finalized", false), (Text(final, "phase"), final.GetProperty("isPublicBoardFrozen").GetBoolean()));
        Assert.Equal(JsonValueKind.String, final.GetProperty("finalizedAt").ValueKind);
        Assert.Equal([(1, "Seeded Team", 1, 250, true), (2, "Idle Team", 0, 0, false)], Rows(final));
        Assert.True(final.GetProperty("rows")[0].GetProperty("problems")[0].GetProperty("isSolved").GetBoolean());

        Assert.Equal("Only an ended contest can be finalized.", await DetailAsync(await PostAsync(organizer, finalize)));
    }

    [Fact]
    public async Task A_running_contest_cannot_be_finalized()
    {
        var organizer = await SignedInOrganizerAsync();
        var seeded = await SeedContestAsync(Stage.Running);

        Assert.Equal("Only an ended contest can be finalized.", await DetailAsync(await PostAsync(organizer, $"/api/organizer/contests/{seeded.ContestId}/finalize")));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"/api/organizer/contests/{Guid.NewGuid()}/finalize")).StatusCode);
        await using var db = Fixture.Database.CreateContext();
        Assert.Equal(ContestStatus.Published, (await db.Contests.SingleAsync(c => c.Id == seeded.ContestId)).Status);
    }

    private static string Scoreboard(Guid contestId) => $"/api/contests/{contestId}/scoreboard";

    private static Action<Submission> Judge(Verdict verdict) => s => s.Complete(verdict, 10, 1024, s.ReceivedAt.AddSeconds(5));

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();

    private static (int, string?, int, int, bool)[] Rows(JsonElement scoreboard) =>
        [.. scoreboard.GetProperty("rows").EnumerateArray().Select(r => (
            r.GetProperty("rank").GetInt32(), Text(r, "displayName"), r.GetProperty("solvedCount").GetInt32(), r.GetProperty("totalPenalty").GetInt32(), r.GetProperty("isMine").GetBoolean()))];

    private async Task<DateTime> StartsAtAsync(Guid contestId)
    {
        await using var db = Fixture.Database.CreateContext();
        return await db.Contests.Where(c => c.Id == contestId).Select(c => c.Schedule.StartsAt).SingleAsync();
    }
}
