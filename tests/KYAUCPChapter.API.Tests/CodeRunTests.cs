using System.Net;
using KYAUCPChapter.Infrastructure.Judging;

namespace KYAUCPChapter.API.Tests;

public sealed class CodeRunTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Source = "print(sum(map(int, input().split())))";

    [Fact]
    public async Task Runs_have_their_own_rate_limit_and_report_when_the_judge_is_unavailable()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var run = Runs(seeded.ContestId, seeded.InternalId);

        var unavailable = await PostAsync(student.Client, run, new { language = "python3", sourceCode = Source });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.Equal(CodeRunService.UnavailableMessage, (await ReadJsonAsync(unavailable)).GetProperty("detail").GetString());

        var limited = await PostAsync(student.Client, run, new { language = "python3", sourceCode = Source });
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal("You can run code once every 5 seconds. Wait a moment and try again.", (await ReadJsonAsync(limited)).GetProperty("detail").GetString());
        Assert.NotNull(limited.Headers.RetryAfter);

        var submitted = await PostAsync(student.Client, $"{Problems(seeded.ContestId)}/{seeded.InternalId}/submissions", new { language = "python3", sourceCode = Source });
        Assert.Equal(HttpStatusCode.Created, submitted.StatusCode);
    }

    [Fact]
    public async Task Run_requests_are_validated()
    {
        var students = new[]
        {
            await StudentAsync("221-15-001"),
            await StudentAsync("221-15-002"),
            await StudentAsync("221-15-003")
        };
        var seeded = await SeedContestAsync(Stage.Running, individuals: [.. students.Select(s => s.Id)]);
        var run = Runs(seeded.ContestId, seeded.InternalId);

        Assert.Equal(["SourceCode"], await ErrorKeysAsync(await PostAsync(students[0].Client, run, new { language = "python3", sourceCode = " " })));
        Assert.Equal(["Language"], await ErrorKeysAsync(await PostAsync(students[1].Client, run, new { language = "brainfuck", sourceCode = Source })));
    }

    [Fact]
    public async Task Only_registered_participants_can_run_and_only_while_the_contest_runs()
    {
        var outsider = await StudentAsync("221-15-001");
        var late = await StudentAsync("221-15-002");
        var participant = await StudentAsync("221-15-003");
        var running = await SeedContestAsync(Stage.Running, individuals: [participant.Id]);
        var ended = await SeedContestAsync(Stage.Ended, individuals: [late.Id]);
        var body = new { language = "python3", sourceCode = Source };

        Assert.Equal(
            "Only registered participants can open this contest's problems.",
            await ForbiddenDetailAsync(await PostAsync(outsider.Client, Runs(running.ContestId, running.InternalId), body)));
        Assert.Equal("You can run code while the contest is running, or for practice once the final standings are published.", await DetailAsync(await PostAsync(late.Client, Runs(ended.ContestId, ended.InternalId), body)));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(participant.Client, Runs(running.ContestId, running.TophId), body)).StatusCode);
    }

    [Fact]
    public async Task Only_organizers_can_test_a_solution_on_every_test_case_in_any_phase()
    {
        var student = await StudentAsync("221-15-001");
        using var organizer = await SignedInOrganizerAsync();
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);
        var run = OrganizerRuns(seeded.ContestId, seeded.InternalId);
        var body = new { language = "python3", sourceCode = Source };

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, run, body)).StatusCode);

        var unavailable = await PostAsync(organizer, run, body);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.Equal(CodeRunService.UnavailableMessage, (await ReadJsonAsync(unavailable)).GetProperty("detail").GetString());
        Assert.Equal(HttpStatusCode.TooManyRequests, (await PostAsync(organizer, run, body)).StatusCode);
    }

    [Fact]
    public async Task Organizer_runs_are_validated_and_only_for_internal_problems()
    {
        using var first = await SignedInOrganizerAsync("first@kyau.test");
        using var second = await SignedInOrganizerAsync("second@kyau.test");
        var seeded = await SeedContestAsync(Stage.Draft);

        Assert.Equal(["SourceCode"], await ErrorKeysAsync(await PostAsync(first, OrganizerRuns(seeded.ContestId, seeded.InternalId), new { language = "python3", sourceCode = " " })));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(second, OrganizerRuns(seeded.ContestId, seeded.TophId), new { language = "python3", sourceCode = Source })).StatusCode);
    }

    [Fact]
    public async Task Custom_input_runs_share_the_run_rate_limit()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var unavailable = await PostAsync(student.Client, CustomRuns(seeded.ContestId, seeded.InternalId), new { language = "python3", sourceCode = Source, input = "1 2" });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.Equal(CodeRunService.UnavailableMessage, (await ReadJsonAsync(unavailable)).GetProperty("detail").GetString());

        var limited = await PostAsync(student.Client, Runs(seeded.ContestId, seeded.InternalId), new { language = "python3", sourceCode = Source });
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
    }

    [Fact]
    public async Task A_custom_input_run_right_after_a_sample_run_is_refused()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var first = await PostAsync(student.Client, Runs(seeded.ContestId, seeded.InternalId), new { language = "python3", sourceCode = Source });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, first.StatusCode);

        var limited = await PostAsync(student.Client, CustomRuns(seeded.ContestId, seeded.InternalId), new { language = "python3", sourceCode = Source, input = "1 2" });
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.InRange(int.Parse(limited.Headers.GetValues("Retry-After").Single()), 1, 5);
    }

    [Fact]
    public async Task Custom_input_runs_are_validated_and_only_for_registered_participants()
    {
        var outsider = await StudentAsync("221-15-001");
        var participant = await StudentAsync("221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [participant.Id]);
        var run = CustomRuns(seeded.ContestId, seeded.InternalId);

        Assert.Equal(
            ["Input"],
            await ErrorKeysAsync(await PostAsync(participant.Client, run, new { language = "python3", sourceCode = Source, input = new string('1', CodeRunService.MaxCustomInputBytes + 1) })));
        Assert.Equal(
            "Only registered participants can open this contest's problems.",
            await ForbiddenDetailAsync(await PostAsync(outsider.Client, run, new { language = "python3", sourceCode = Source, input = "" })));
    }

    private static string Runs(Guid contestId, Guid problemId) => $"{Problems(contestId)}/{problemId}/runs";

    private static string CustomRuns(Guid contestId, Guid problemId) => $"{Problems(contestId)}/{problemId}/custom-runs";

    private static string OrganizerRuns(Guid contestId, Guid problemId) => $"/api/organizer/contests/{contestId}/problems/{problemId}/runs";
}
