using System.Net;
using System.Text;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Judging;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Tests;

public sealed class Judge0JudgeProviderTests
{
    private static readonly DateTime Now = new(2026, 12, 1, 9, 0, 0, DateTimeKind.Utc);

    private readonly FakeJudge0 _judge0 = new();

    [Fact]
    public async Task Runs_every_test_case_in_order_and_reports_the_largest_time_and_memory()
    {
        var problem = NewProblem([new("1 2", "3", IsSample: true), new("5 7", "12")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, time: "0.012", memory: 2048, stdout: "3\n")];
        _judge0.Results["5 7"] = [FakeJudge0.Status(3, time: "0.031", memory: 3100.5, stdout: "12\n")];

        var outcome = await Provider().SubmitAsync(Request(problem, "cpp17", "int main() {}"), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.Judged(Verdict.Accepted, 31, 3101), outcome);
        Assert.Equal(["1 2", "5 7"], _judge0.Created.Select(c => FakeJudge0.Decode(c, "stdin")));
        var body = _judge0.Created[0];
        Assert.Equal(
            ("int main() {}", false, 54, "-std=c++17", 2.0, 20.0, 262144),
            (FakeJudge0.Decode(body, "source_code"), body.TryGetProperty("expected_output", out _), body.GetProperty("language_id").GetInt32(), body.GetProperty("compiler_options").GetString(),
                body.GetProperty("cpu_time_limit").GetDouble(), body.GetProperty("wall_time_limit").GetDouble(), body.GetProperty("memory_limit").GetInt32()));
        Assert.All(_judge0.Requests, r => Assert.Contains("base64_encoded=true", r));
    }

    [Fact]
    public async Task Submissions_are_sent_with_a_content_length_because_Judge0_ignores_chunked_bodies()
    {
        var problem = NewProblem([new("1 2", "3"), new("5 7", "12")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, stdout: "3")];
        _judge0.Results["5 7"] = [FakeJudge0.Status(3, stdout: "12")];

        await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(2, _judge0.CreateContentLengths.Count);
        Assert.All(_judge0.CreateContentLengths, length => Assert.True(length > 0));
    }

    [Fact]
    public async Task Stops_at_the_first_failing_test_case()
    {
        var problem = NewProblem([new("1 2", "3"), new("5 7", "12")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, time: "0.010", memory: 1024, stdout: "4\n")];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.Judged(Verdict.WrongAnswer, 10, 1024, 1), outcome);
        Assert.Single(_judge0.Created);
    }

    [Theory]
    [InlineData(5, 1000, Verdict.TimeLimitExceeded, 3)]
    [InlineData(7, 262144, Verdict.MemoryLimitExceeded, 3)]
    [InlineData(11, 2048, Verdict.RuntimeError, 3)]
    [InlineData(6, null, Verdict.CompilationError, null)]
    public async Task A_failing_verdict_reports_the_test_number_counting_samples_in_position_order(int statusId, int? memoryKb, Verdict verdict, int? failedTest)
    {
        var problem = NewProblem([new("s", "s", IsSample: true), new("h1", "h1"), new("h2", "h2"), new("h3", "h3")]);
        _judge0.Results["s"] = [FakeJudge0.Status(3, stdout: "s")];
        _judge0.Results["h1"] = [FakeJudge0.Status(3, stdout: "h1")];
        _judge0.Results["h2"] = [FakeJudge0.Status(statusId, memory: memoryKb, compileOutput: "error")];

        var outcome = Assert.IsType<JudgeOutcome.Judged>(await Provider().SubmitAsync(Request(problem), CancellationToken.None));

        Assert.Equal((verdict, failedTest), (outcome.Verdict, outcome.FailedTestNumber));
    }

    [Fact]
    public async Task An_accepted_submission_has_no_failed_test()
    {
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, stdout: "3")];

        var outcome = Assert.IsType<JudgeOutcome.Judged>(await Provider().SubmitAsync(Request(NewProblem([new("1 2", "3")])), CancellationToken.None));

        Assert.Null(outcome.FailedTestNumber);
    }

    [Fact]
    public async Task Waits_while_the_run_is_queued_or_processing()
    {
        var problem = NewProblem([new("1 2", "3")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(1), FakeJudge0.Status(2), FakeJudge0.Status(3, time: "0.005", memory: 900, stdout: "3")];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.Judged(Verdict.Accepted, 5, 900), outcome);
        Assert.Equal(3, _judge0.Requests.Count(r => r.StartsWith("GET", StringComparison.Ordinal)));
    }

    [Theory]
    [InlineData(5, 1000, Verdict.TimeLimitExceeded)]
    [InlineData(6, null, Verdict.CompilationError)]
    [InlineData(7, 262144, Verdict.MemoryLimitExceeded)]
    [InlineData(11, 262143, Verdict.RuntimeError)]
    [InlineData(12, null, Verdict.RuntimeError)]
    public async Task Maps_Judge0_statuses_to_verdicts(int statusId, int? memoryKb, Verdict expected)
    {
        var problem = NewProblem([new("1 2", "3")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(statusId, memory: memoryKb)];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(expected, Assert.IsType<JudgeOutcome.Judged>(outcome).Verdict);
    }

    [Theory]
    [InlineData(null, Verdict.Accepted)]
    [InlineData("\n", Verdict.Accepted)]
    [InlineData("0\n", Verdict.WrongAnswer)]
    public async Task Empty_expected_output_accepts_only_a_program_that_prints_no_tokens(string? stdout, Verdict expected)
    {
        var problem = NewProblem([new("0", "")]);
        _judge0.Results["0"] = [FakeJudge0.Status(3, time: "0.001", memory: 512, stdout: stdout)];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(expected, Assert.IsType<JudgeOutcome.Judged>(outcome).Verdict);
    }

    [Theory]
    [InlineData("YES\n", "yes", Verdict.Accepted)]
    [InlineData("1 2 3\n", "1\n2   3", Verdict.Accepted)]
    [InlineData("1 2 3\n", "1 2", Verdict.WrongAnswer)]
    [InlineData("0.5\n", "5e-1", Verdict.WrongAnswer)]
    public async Task By_default_the_judge_applies_the_spec_defaults(string expectedOutput, string stdout, Verdict expected)
    {
        _judge0.Results["1"] = [FakeJudge0.Status(3, stdout: stdout)];

        var outcome = await Provider().SubmitAsync(Request(NewProblem([new("1", expectedOutput)])), CancellationToken.None);

        Assert.Equal(expected, Assert.IsType<JudgeOutcome.Judged>(outcome).Verdict);
        Assert.All(_judge0.Requests.Where(r => r.StartsWith("GET", StringComparison.Ordinal)), r => Assert.Contains("fields=status,time,memory,stdout,", r, StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("YES\n", "yes\n", Verdict.WrongAnswer)]
    [InlineData("YES\n", "YES \n", Verdict.WrongAnswer)]
    [InlineData("YES\n", "YES\n", Verdict.Accepted)]
    [InlineData("0.333333333 2\n", "3.333334e-1 2\n", Verdict.Accepted)]
    [InlineData("0.333333333 2\n", "0.3334 2\n", Verdict.WrongAnswer)]
    public async Task The_judge_applies_the_problems_checking_settings(string expectedOutput, string stdout, Verdict expected)
    {
        _judge0.Results["1"] = [FakeJudge0.Status(3, stdout: stdout)];
        var problem = NewProblem([new("1", expectedOutput)], new OutputChecking(true, true, 1e-6, null));

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(expected, Assert.IsType<JudgeOutcome.Judged>(outcome).Verdict);
    }

    [Fact]
    public async Task A_wrong_answer_on_a_later_test_stops_judging_there()
    {
        var problem = NewProblem([new("1", "1"), new("2", "4"), new("3", "9")]);
        _judge0.Results["1"] = [FakeJudge0.Status(3, time: "0.004", memory: 800, stdout: "1")];
        _judge0.Results["2"] = [FakeJudge0.Status(3, time: "0.006", memory: 900, stdout: "5")];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.Judged(Verdict.WrongAnswer, 6, 900, 2), outcome);
        Assert.Equal(2, _judge0.Created.Count);
    }

    [Theory]
    [InlineData(13, "Internal Error")]
    [InlineData(14, "Exec Format Error")]
    public async Task Judge0_system_errors_are_provider_failures(int statusId, string description)
    {
        var problem = NewProblem([new("1 2", "3")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(statusId, description: description)];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.ProviderFailure($"Judge0 reported '{description}' (status {statusId}) on test 1."), outcome);
    }

    [Fact]
    public async Task A_compilation_timeout_is_a_provider_failure_not_a_verdict()
    {
        var problem = NewProblem([new("1 2", "3"), new("5 7", "12")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, stdout: "3")];
        _judge0.Results["5 7"] = [FakeJudge0.Status(6, description: "Compilation Error", compileOutput: "Compilation time limit exceeded.")];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.ProviderFailure("Judge0 ran out of time compiling the code on test 2 (the judge was overloaded). Retry the submission."), outcome);
        Assert.All(_judge0.Requests.Where(r => r.StartsWith("GET", StringComparison.Ordinal)), r => Assert.Contains("compile_output", r, StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_real_compilation_error_is_still_a_verdict()
    {
        var problem = NewProblem([new("1 2", "3")]);
        _judge0.Results["1 2"] = [FakeJudge0.Status(6, description: "Compilation Error", compileOutput: "main.cpp:1:10: error: expected ';'")];

        var outcome = await Provider().SubmitAsync(Request(problem), CancellationToken.None);

        Assert.Equal(Verdict.CompilationError, Assert.IsType<JudgeOutcome.Judged>(outcome).Verdict);
    }

    [Fact]
    public async Task Http_errors_are_provider_failures_with_the_response_detail()
    {
        _judge0.CreateStatus = HttpStatusCode.UnprocessableEntity;
        _judge0.CreateBody = """{"memory_limit":["must be less than or equal to 512000"]}""";

        var outcome = await Provider().SubmitAsync(Request(NewProblem([new("1 2", "3")])), CancellationToken.None);

        Assert.Equal(
            new JudgeOutcome.ProviderFailure("""Judge0 returned HTTP 422 when creating test 1: {"memory_limit":["must be less than or equal to 512000"]}"""),
            outcome);
    }

    [Fact]
    public async Task Unreachable_Judge0_is_a_provider_failure()
    {
        _judge0.Throw = new HttpRequestException("Connection refused");

        var outcome = await Provider().SubmitAsync(Request(NewProblem([new("1 2", "3")])), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.ProviderFailure("Judge0 could not be reached on test 1: Connection refused"), outcome);
    }

    [Fact]
    public async Task A_run_that_never_finishes_is_a_provider_failure()
    {
        _judge0.Results["1 2"] = [FakeJudge0.Status(1)];

        var outcome = await Provider(runTimeout: TimeSpan.Zero).SubmitAsync(Request(NewProblem([new("1 2", "3")])), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.ProviderFailure("Judge0 did not finish test 1 within 0 seconds."), outcome);
    }

    [Fact]
    public async Task A_language_without_a_Judge0_mapping_is_a_provider_failure()
    {
        var outcome = await Provider().SubmitAsync(Request(NewProblem([new("1 2", "3")]), "java"), CancellationToken.None);

        Assert.Equal(new JudgeOutcome.ProviderFailure("Judge0 has no language mapping for 'java'."), outcome);
        Assert.Empty(_judge0.Requests);
    }

    [Fact]
    public async Task Configuration_registers_Judge0_with_its_address_and_auth_token()
    {
        var services = Services(new()
        {
            ["Judge0:BaseUrl"] = "http://judge0.internal:2358/api",
            ["Judge0:AuthToken"] = "test-token",
            ["Judge0:PollInterval"] = "00:00:00",
            ["Judge0:Languages:c:Id"] = "50",
            ["Judge0:Languages:cpp17:Id"] = "54",
            ["Judge0:Languages:java:Id"] = "62",
            ["Judge0:Languages:python3:Id"] = "71"
        });
        services.AddHttpClient<Judge0Client>().ConfigurePrimaryHttpMessageHandler(() => _judge0);
        _judge0.Results["1 2"] = [FakeJudge0.Status(3, stdout: "3")];
        await using var provider = services.BuildServiceProvider();

        var judge = Assert.Single(provider.GetServices<IJudgeProvider>());
        await judge.SubmitAsync(Request(NewProblem([new("1 2", "3")]), "python3"), CancellationToken.None);

        Assert.Equal(ProblemType.Internal, judge.ProblemType);
        Assert.StartsWith("POST http://judge0.internal:2358/api/submissions?", _judge0.Requests[0], StringComparison.Ordinal);
        Assert.All(_judge0.AuthTokens, token => Assert.Equal("test-token", token));
        Assert.Equal(71, _judge0.Created[0].GetProperty("language_id").GetInt32());
    }

    [Fact]
    public void Judge0_is_not_registered_without_an_address_and_rejects_incomplete_language_maps()
    {
        using (var unconfigured = Services([]).BuildServiceProvider())
        {
            Assert.Empty(unconfigured.GetServices<IJudgeProvider>());
        }

        using var incomplete = Services(new() { ["Judge0:BaseUrl"] = "http://judge0.internal:2358", ["Judge0:Languages:c:Id"] = "50" }).BuildServiceProvider();
        var error = Assert.Throws<OptionsValidationException>(() => incomplete.GetRequiredService<IOptions<Judge0Options>>().Value);
        Assert.Contains("Judge0:Languages must map every supported submission language", error.Message, StringComparison.Ordinal);
    }

    private static ServiceCollection Services(Dictionary<string, string?> settings)
    {
        var services = new ServiceCollection();
        services.AddSingleton(TimeProvider.System);
        services.AddJudging(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        return services;
    }

    private Judge0JudgeProvider Provider(TimeSpan? runTimeout = null)
    {
        var options = FakeJudge0.Options(runTimeout);
        return new(new Judge0Client(new HttpClient(_judge0) { BaseAddress = new Uri("http://judge0.test/") }, options, TimeProvider.System), options);
    }

    private static Problem NewProblem(TestCaseContent[] testCases, OutputChecking? outputChecking = null)
    {
        var contest = Contest.Create("Judge0 Contest", null, ContestMode.Individual, new ContestSchedule(Now.AddDays(1), Now.AddDays(2), Now.AddDays(3), 300, null), Now);
        return contest.AddInternalProblem("A", "Sum", "Print a + b.", 2000, 262144, testCases, Now, outputChecking);
    }

    private static JudgeRequest Request(Problem problem, string language = "cpp17", string source = "int main() {}") =>
        new(Guid.CreateVersion7(), language, source, problem);
}
