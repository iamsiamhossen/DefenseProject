using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class OrganizerSubmissionTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Organizer_sees_every_submission_with_its_participant_and_failure_reason()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, []));
        var failed = await SeedSubmissionAsync(seeded.ContestId, leader.Id, minutesAgo: 2, s => s.Fail("Judge0 returned HTTP 503 when creating test 1"));
        var pending = await SeedSubmissionAsync(seeded.ContestId, leader.Id, minutesAgo: 1);

        var all = await ReadJsonAsync(await organizer.GetAsync(Submissions(seeded.ContestId)));

        Assert.Equal(
            [(pending, "Pending", "Seeded Team", "Leader Student", null), (failed, "Failed", "Seeded Team", "Leader Student", "Judge0 returned HTTP 503 when creating test 1")],
            [.. all.EnumerateArray().Select(s => (
                s.GetProperty("submission").GetProperty("id").GetGuid(),
                Text(s.GetProperty("submission"), "status"),
                Text(s, "participant"),
                Text(s.GetProperty("submission"), "submittedBy"),
                s.GetProperty("failureReason").GetString()))]);
        Assert.DoesNotContain("sourceCode", all.GetRawText());

        var onlyFailed = await ReadJsonAsync(await organizer.GetAsync($"{Submissions(seeded.ContestId)}?status=Failed"));
        Assert.Equal([failed], [.. onlyFailed.EnumerateArray().Select(s => s.GetProperty("submission").GetProperty("id").GetGuid())]);
    }

    [Fact]
    public async Task Organizers_see_the_failed_test_number_but_participants_and_public_boards_do_not()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-102", "Leader Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, []));
        var submission = await SeedSubmissionAsync(seeded.ContestId, leader.Id, minutesAgo: 1, s => s.Complete(Verdict.WrongAnswer, 10, 1024, DateTime.UtcNow, 3));

        var list = Assert.Single((await ReadJsonAsync(await organizer.GetAsync(Submissions(seeded.ContestId)))).EnumerateArray());
        var detail = await ReadJsonAsync(await organizer.GetAsync($"{Submissions(seeded.ContestId)}/{submission}"));
        var monitor = (await ReadJsonAsync(await organizer.GetAsync("/api/organizer/judging"))).GetProperty("submissions").EnumerateArray()
            .Single(s => s.GetProperty("submission").GetProperty("id").GetGuid() == submission);

        Assert.Equal((3, 3, 3), (list.GetProperty("failedTestNumber").GetInt32(), detail.GetProperty("failedTestNumber").GetInt32(), monitor.GetProperty("failedTestNumber").GetInt32()));
        foreach (var path in new[]
        {
            $"/api/contests/{seeded.ContestId}/submissions",
            $"/api/contests/{seeded.ContestId}/submissions/{submission}",
            $"/api/contests/{seeded.ContestId}/scoreboard",
        })
        {
            var response = await leader.Client.GetAsync(path);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.DoesNotContain("failedTest", await response.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task Organizer_retries_a_failed_submission_and_only_failed_ones()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);
        var failed = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 2, s => s.Fail("Judging was interrupted."));
        var pending = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 1);

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{failed}/retry")).StatusCode);
        Assert.Equal("This action is not allowed for a Pending submission.", await DetailAsync(await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{pending}/retry")));

        var retried = await LoadAsync(failed);
        Assert.Equal((SubmissionStatus.Pending, null), (retried.Status, retried.FailureReason));
    }

    [Fact]
    public async Task Organizer_cancels_an_unresolved_submission_with_a_reason()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);
        var failed = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 2, s => s.Fail("Remote judge unavailable."));
        var completed = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 1, s => s.Complete(Verdict.Accepted, 10, 1024, DateTime.UtcNow));
        var cancel = $"{Submissions(seeded.ContestId)}/{failed}/cancel";

        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, cancel, new { reason = " " })));
        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, cancel, new { reason = new string('x', 501) })));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, cancel, new { reason = "Duplicate remote run" })).StatusCode);
        Assert.Equal(
            "A Completed submission cannot be cancelled.",
            await DetailAsync(await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{completed}/cancel", new { reason = "Duplicate" })));

        var cancelled = await LoadAsync(failed);
        Assert.Equal((SubmissionStatus.Cancelled, "Duplicate remote run"), (cancelled.Status, cancelled.CancellationReason));
        Assert.NotNull(cancelled.CancelledByUserId);
        Assert.NotEqual(student.Id, cancelled.CancelledByUserId);
    }

    [Fact]
    public async Task Review_endpoints_are_for_organizers_and_scoped_to_the_contest()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);
        var other = await SeedContestAsync(Stage.Ended);
        var failed = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 1, s => s.Fail("Judge0 unavailable."));

        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync(Submissions(seeded.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, $"{Submissions(seeded.ContestId)}/{failed}/retry")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Submissions(other.ContestId)}/{failed}/retry")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{Guid.NewGuid()}/cancel", new { reason = "Duplicate" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync(Submissions(Guid.NewGuid()))).StatusCode);
        Assert.Equal(SubmissionStatus.Failed, (await LoadAsync(failed)).Status);
    }

    [Fact]
    public async Task Organizer_rejudges_one_submission_or_every_judged_one_in_a_contest_or_problem()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);
        var first = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 3, s => s.Complete(Verdict.WrongAnswer, 10, 1024, DateTime.UtcNow));
        var second = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 2, s => s.Complete(Verdict.Accepted, 10, 1024, DateTime.UtcNow));
        var failed = await SeedSubmissionAsync(seeded.ContestId, student.Id, minutesAgo: 1, s => s.Fail("Judge0 unavailable."));

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{first}/rejudge")).StatusCode);
        Assert.Equal("Only judged submissions can be rejudged.", await DetailAsync(await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/{failed}/rejudge")));
        var rejudged = await LoadAsync(first);
        Assert.Equal((SubmissionStatus.Pending, (Verdict?)null, (DateTime?)null), (rejudged.Status, rejudged.Verdict, rejudged.JudgedAt));

        var forTophProblem = await ReadJsonAsync(await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/rejudge?problemId={seeded.TophId}"));
        Assert.Equal(0, forTophProblem.GetProperty("rejudged").GetInt32());
        var all = await ReadJsonAsync(await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/rejudge"));
        Assert.Equal(1, all.GetProperty("rejudged").GetInt32());
        Assert.Equal((SubmissionStatus.Pending, SubmissionStatus.Failed), ((await LoadAsync(second)).Status, (await LoadAsync(failed)).Status));

        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Submissions(seeded.ContestId)}/rejudge?problemId={Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Submissions(Guid.NewGuid())}/rejudge")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, $"{Submissions(seeded.ContestId)}/rejudge")).StatusCode);
    }

    private static string Submissions(Guid contestId) => $"/api/organizer/contests/{contestId}/submissions";

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();

    private async Task<Guid> SeedSubmissionAsync(Guid contestId, Guid studentId, int minutesAgo, Action<Submission>? judged = null)
    {
        DateTime startsAt;
        await using (var db = Fixture.Database.CreateContext())
        {
            startsAt = await db.Contests.Where(c => c.Id == contestId).Select(c => c.Schedule.StartsAt).SingleAsync();
        }

        var receivedAt = DateTime.UtcNow.AddMinutes(-minutesAgo);
        return await SeedSubmissionAsync(contestId, studentId, receivedAt < startsAt.AddMinutes(300) ? receivedAt : startsAt.AddMinutes(10 - minutesAgo), judged);
    }

    private async Task<Submission> LoadAsync(Guid id)
    {
        await using var db = Fixture.Database.CreateContext();
        return await db.Submissions.AsNoTracking().SingleAsync(s => s.Id == id);
    }
}
