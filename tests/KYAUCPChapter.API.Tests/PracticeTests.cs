using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class PracticeTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Source = "int main() {}";

    [Fact]
    public async Task Any_approved_student_can_practise_a_finalized_contest_and_sees_only_their_own_practice()
    {
        var organizer = await SignedInOrganizerAsync();
        var participant = await StudentAsync("221-15-001", "Anika Rahman");
        var outsider = await StudentAsync("221-15-002", "Bashir Ahmed");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [participant.Id]);
        await FinalizeAsync(organizer, seeded.ContestId);

        Assert.Equal(HttpStatusCode.OK, (await outsider.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.InternalId}")).StatusCode);
        var submitted = await SubmitAsync(outsider.Client, seeded.ContestId, seeded.InternalId);
        Assert.Equal(HttpStatusCode.Created, submitted.StatusCode);
        var practice = await ReadJsonAsync(submitted);
        Assert.True(practice.GetProperty("isPractice").GetBoolean());

        Assert.Single((await ReadJsonAsync(await outsider.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions"))).EnumerateArray());
        Assert.Empty((await ReadJsonAsync(await participant.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions"))).EnumerateArray());
        var review = Assert.Single((await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{seeded.ContestId}/submissions"))).EnumerateArray());
        Assert.True(review.GetProperty("submission").GetProperty("isPractice").GetBoolean());

        await using var db = Fixture.Database.CreateContext();
        var practiceId = practice.GetProperty("id").GetGuid();
        Assert.Null((await db.Submissions.SingleAsync(s => s.Id == practiceId)).RegistrationId);
    }

    [Fact]
    public async Task Practice_stays_closed_until_finalization_and_needs_an_approved_account()
    {
        var organizer = await SignedInOrganizerAsync();
        var outsider = await StudentAsync("221-15-001", "Anika Rahman");
        var pending = await RegisteredStudentAsync("221-15-002", "Bashir Ahmed", approved: false);
        var seeded = await SeedContestAsync(Stage.Ended);

        Assert.Equal(
            "Only registered participants can open this contest's problems.",
            await ForbiddenDetailAsync(await SubmitAsync(outsider.Client, seeded.ContestId, seeded.InternalId)));

        await FinalizeAsync(organizer, seeded.ContestId);
        Assert.Equal(StudentApprovalGate.PendingMessage, await DetailAsync(await SubmitAsync(pending.Client, seeded.ContestId, seeded.InternalId)));
        var approved = await StudentAsync("221-15-003", "Chaity Das");
        Assert.Equal(HttpStatusCode.NotFound, (await SubmitAsync(approved.Client, seeded.ContestId, seeded.TophId)).StatusCode);
    }

    [Fact]
    public async Task An_accepted_practice_submission_changes_no_standings_or_leaderboard()
    {
        var organizer = await SignedInOrganizerAsync();
        var participant = await StudentAsync("221-15-001", "Anika Rahman");
        var outsider = await StudentAsync("221-15-002", "Bashir Ahmed");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [participant.Id]);
        await FinalizeAsync(organizer, seeded.ContestId);
        using var visitor = NewClient();
        var scoreboard = $"{Contest(seeded.ContestId)}/scoreboard";
        var rowsBefore = (await ReadJsonAsync(await visitor.GetAsync(scoreboard))).GetProperty("rows").GetRawText();
        var leaderboardBefore = (await ReadJsonAsync(await visitor.GetAsync("/api/leaderboard"))).GetRawText();

        var practiceId = (await ReadJsonAsync(await SubmitAsync(outsider.Client, seeded.ContestId, seeded.InternalId))).GetProperty("id").GetGuid();
        await using (var db = Fixture.Database.CreateContext())
        {
            var practice = await db.Submissions.SingleAsync(s => s.Id == practiceId);
            practice.StartProcessing();
            practice.Complete(Verdict.Accepted, 5, 1024, DateTime.UtcNow);
            await db.SaveChangesAsync();
        }

        Assert.Equal(rowsBefore, (await ReadJsonAsync(await visitor.GetAsync(scoreboard))).GetProperty("rows").GetRawText());
        Assert.Equal(leaderboardBefore, (await ReadJsonAsync(await visitor.GetAsync("/api/leaderboard"))).GetRawText());
    }

    private static Task<HttpResponseMessage> SubmitAsync(HttpClient client, Guid contestId, Guid problemId) =>
        PostAsync(client, $"{Problems(contestId)}/{problemId}/submissions", new { language = "cpp17", sourceCode = Source });

    private static async Task FinalizeAsync(HttpClient organizer, Guid contestId) =>
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{contestId}/finalize")).StatusCode);
}
