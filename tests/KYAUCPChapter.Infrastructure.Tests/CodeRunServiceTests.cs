using System.Text.Json;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Infrastructure.Judging;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using Microsoft.Extensions.Logging.Abstractions;

namespace KYAUCPChapter.Infrastructure.Tests;

public sealed class CodeRunServiceTests(DatabaseFixture fixture) : DatabaseTest(fixture)
{
    private const string FirstInput = "1 2";
    private const string SecondInput = "5 7";
    private const string HiddenInput = "1000000000 1000000000";
    private readonly FakeJudge0 _judge0 = new();
    private Guid? _student;

    [Fact]
    public async Task Runs_the_code_on_every_open_test_case_and_never_on_hidden_ones()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results[FirstInput] = [FakeJudge0.Status(1), FakeJudge0.Status(3, time: "0.004", memory: 1536, stdout: "3\n", stderr: "debug line\n")];
        _judge0.Results[SecondInput] = [FakeJudge0.Status(3, time: "0.005", memory: 2048, stdout: "13\n")];

        var result = await RunAsync(contest, DuringContest);

        Assert.Equal((false, ""), (result!.CompilationError, result.CompilerOutput));
        Assert.Equal(
            [
                new TestRunResult(1, TestRunOutcome.Passed, FirstInput, "3", "3\n", "debug line\n", 4, 1536, false),
                new TestRunResult(2, TestRunOutcome.WrongAnswer, SecondInput, "12", "13\n", "", 5, 2048, false),
            ],
            result.Tests);
        Assert.Equal([FirstInput, SecondInput], _judge0.Created.Select(c => FakeJudge0.Decode(c, "stdin")));
        Assert.DoesNotContain(_judge0.Created, c => FakeJudge0.Decode(c, "stdin") == HiddenInput);
        var first = _judge0.Created[0];
        Assert.Equal(
            (false, 54, 1.0, 262144),
            (first.TryGetProperty("expected_output", out _), first.GetProperty("language_id").GetInt32(), first.GetProperty("cpu_time_limit").GetDouble(), first.GetProperty("memory_limit").GetInt32()));
    }

    [Theory]
    [InlineData(5, 1000, null, TestRunOutcome.TimeLimitExceeded)]
    [InlineData(11, 2048, null, TestRunOutcome.RuntimeError)]
    [InlineData(7, 262144, null, TestRunOutcome.MemoryLimitExceeded)]
    [InlineData(3, 1024, "4\n", TestRunOutcome.WrongAnswer)]
    [InlineData(3, 1024, null, TestRunOutcome.WrongAnswer)]
    [InlineData(3, 1024, "3\n", TestRunOutcome.Passed)]
    [InlineData(3, 1024, "  3  ", TestRunOutcome.Passed)]
    public async Task Maps_each_test_result_to_an_outcome(int statusId, int? memory, string? stdout, TestRunOutcome expected)
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results[FirstInput] = [FakeJudge0.Status(statusId, memory: memory, stdout: stdout)];
        _judge0.Results[SecondInput] = [FakeJudge0.Status(3)];

        var result = await RunAsync(contest, DuringContest);

        Assert.Equal(expected, result!.Tests[0].Outcome);
    }

    [Fact]
    public async Task A_compilation_error_stops_the_run_and_returns_the_compiler_messages()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results[FirstInput] = [FakeJudge0.Status(6, compileOutput: "main.cpp:1: error: expected ';'")];

        var result = await RunAsync(contest, DuringContest);

        Assert.Equal((true, "main.cpp:1: error: expected ';'"), (result!.CompilationError, result.CompilerOutput));
        Assert.Empty(result.Tests);
        Assert.Single(_judge0.Created);
    }

    [Fact]
    public async Task A_problem_without_open_test_cases_cannot_be_run()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [new(HiddenInput, "2000000000")], Now);
        contest.Publish(Now);
        await SaveAsync(contest);

        var error = await Assert.ThrowsAsync<DomainException>(() => RunAsync(contest, DuringContest));

        Assert.Equal("This problem has no open test cases to run. Submit your solution to have it judged.", error.Message);
        Assert.Empty(_judge0.Created);
    }

    [Fact]
    public async Task Long_output_is_cut_to_64_KB()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results[FirstInput] = [FakeJudge0.Status(3, stdout: new string('x', CodeRunService.MaxOutputCharacters + 10))];
        _judge0.Results[SecondInput] = [FakeJudge0.Status(3)];

        var result = await RunAsync(contest, DuringContest);

        Assert.Equal((CodeRunService.MaxOutputCharacters, true), (result!.Tests[0].Output.Length, result.Tests[0].Truncated));
    }

    [Fact]
    public async Task Runs_are_only_for_internal_problems_while_the_contest_runs()
    {
        var contest = await SaveAsync(RunningContest());
        var toph = contest.Problems.Single(p => p.Type == ProblemType.Toph);

        await Assert.ThrowsAsync<DomainException>(() => RunAsync(contest, AfterContest));
        await Assert.ThrowsAsync<DomainException>(() => RunAsync(contest, DuringRegistration));
        Assert.Null(await RunAsync(contest, DuringContest, toph.Id));
        Assert.Null(await RunAsync(contest, DuringContest, Guid.NewGuid()));
        Assert.Empty(_judge0.Requests);
    }

    [Fact]
    public async Task Judge_problems_are_reported_as_unavailable_not_as_results()
    {
        var contest = await SaveAsync(RunningContest());

        var unconfigured = await Assert.ThrowsAsync<CodeRunUnavailableException>(() => RunAsync(contest, DuringContest, configured: false));
        Assert.Equal(CodeRunService.UnavailableMessage, unconfigured.Message);

        _judge0.Results[FirstInput] = [FakeJudge0.Status(13, description: "Internal Error")];
        await Assert.ThrowsAsync<CodeRunUnavailableException>(() => RunAsync(contest, DuringContest));

        _judge0.Throw = new HttpRequestException("Connection refused");
        await Assert.ThrowsAsync<CodeRunUnavailableException>(() => RunAsync(contest, DuringContest));
    }

    [Fact]
    public async Task A_disqualified_participant_cannot_run_code_during_the_contest()
    {
        var contest = await SaveAsync(RunningContest());
        var organizer = await AddStudentAsync();
        await StudentAsync(contest, r => r.Disqualify(contest, "Shared code with another team", organizer, DuringContest));

        var error = await Assert.ThrowsAsync<DomainException>(() => RunAsync(contest, DuringContest));

        Assert.Equal("The organizers disqualified this registration, so it can no longer compete.", error.Message);
        Assert.Empty(_judge0.Created);
    }

    [Fact]
    public async Task An_organizer_run_checks_every_test_case_numbered_by_position_in_any_phase()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results[FirstInput] = [FakeJudge0.Status(3, stdout: "3\n")];
        _judge0.Results[HiddenInput] = [FakeJudge0.Status(5, time: "1.002")];
        _judge0.Results[SecondInput] = [FakeJudge0.Status(3, stdout: "12\n")];

        var result = await RunAllAsync(contest, AfterContest);

        Assert.Equal(
            [(1, TestRunOutcome.Passed), (2, TestRunOutcome.TimeLimitExceeded), (3, TestRunOutcome.Passed)],
            result!.Tests.Select(t => (t.Number, t.Outcome)));
        Assert.Equal([FirstInput, HiddenInput, SecondInput], _judge0.Created.Select(c => FakeJudge0.Decode(c, "stdin")));
    }

    [Fact]
    public async Task An_organizer_run_needs_an_internal_problem_with_test_cases()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [], Now);
        contest.AddTophProblem("B", "Remote", "toph-1", "https://toph.co/p/toph-1", Now);
        await SaveAsync(contest);

        var error = await Assert.ThrowsAsync<DomainException>(() => RunAllAsync(contest, Now));

        Assert.Equal("This problem has no test cases yet. Add test cases before testing a solution.", error.Message);
        Assert.Null(await RunAllAsync(contest, Now, contest.Problems.Single(p => p.Type == ProblemType.Toph).Id));
        Assert.Null(await RunAllAsync(contest, Now, Guid.NewGuid()));
        Assert.Empty(_judge0.Requests);
    }

    [Fact]
    public async Task An_organizer_run_cuts_long_test_data_to_64_KB()
    {
        var longOutput = new string('9', CodeRunService.MaxOutputCharacters + 10);
        var contest = NewContest();
        contest.AddInternalProblem("A", "Big", "Print many nines.", 1000, 262144, [new(FirstInput, longOutput)], Now);
        await SaveAsync(contest);
        _judge0.Results[FirstInput] = [FakeJudge0.Status(3)];

        var result = await RunAllAsync(contest, Now);

        Assert.Equal((CodeRunService.MaxOutputCharacters, true), (result!.Tests[0].ExpectedOutput.Length, result.Tests[0].Truncated));
    }

    [Fact]
    public async Task An_organizer_run_checks_output_with_the_problems_settings()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Area", "Print the area.", 1000, 262144, [new(FirstInput, "Area 0.5\n"), new(SecondInput, "Area 0.5\n")], Now, new OutputChecking(true, false, null, 1e-6));
        await SaveAsync(contest);
        _judge0.Results[FirstInput] = [FakeJudge0.Status(3, stdout: "Area   5.0000001e-1")];
        _judge0.Results[SecondInput] = [FakeJudge0.Status(3, stdout: "area 0.5")];

        var result = await RunAllAsync(contest, Now);

        Assert.Equal([TestRunOutcome.Passed, TestRunOutcome.WrongAnswer], result!.Tests.Select(t => t.Outcome));
    }

    [Fact]
    public async Task A_custom_input_run_runs_the_code_once_on_that_input_without_checking_output()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results["4 4"] = [FakeJudge0.Status(3, time: "0.006", memory: 1800, stdout: "8\n", stderr: "debug\n")];

        var result = await RunCustomAsync(contest, DuringContest, "4 4");

        Assert.Equal(new CustomRunResult(false, "", CustomRunOutcome.Finished, "8\n", "debug\n", 6, 1800, false), result);
        var created = Assert.Single(_judge0.Created);
        Assert.Equal("4 4", FakeJudge0.Decode(created, "stdin"));
        Assert.False(created.TryGetProperty("expected_output", out _));
        Assert.Equal((1.0, 262144), (created.GetProperty("cpu_time_limit").GetDouble(), created.GetProperty("memory_limit").GetInt32()));
    }

    [Theory]
    [InlineData(5, 1000, CustomRunOutcome.TimeLimitExceeded)]
    [InlineData(11, 2048, CustomRunOutcome.RuntimeError)]
    [InlineData(7, 262144, CustomRunOutcome.MemoryLimitExceeded)]
    public async Task A_custom_input_run_reports_limits_and_runtime_errors(int statusId, int? memory, CustomRunOutcome expected)
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results["4 4"] = [FakeJudge0.Status(statusId, memory: memory)];

        var result = await RunCustomAsync(contest, DuringContest, "4 4");

        Assert.Equal(expected, result!.Outcome);
    }

    [Fact]
    public async Task A_custom_input_run_returns_compiler_messages_and_cuts_long_output()
    {
        var contest = await SaveAsync(RunningContest());
        _judge0.Results["bad"] = [FakeJudge0.Status(6, compileOutput: "main.cpp:1: error")];
        _judge0.Results["long"] = [FakeJudge0.Status(3, stdout: new string('x', CodeRunService.MaxOutputCharacters + 10))];

        var compile = await RunCustomAsync(contest, DuringContest, "bad");
        var big = await RunCustomAsync(contest, DuringContest, "long");

        Assert.Equal((true, "main.cpp:1: error", (CustomRunOutcome?)null), (compile!.CompilationError, compile.CompilerOutput, compile.Outcome));
        Assert.Equal((CodeRunService.MaxOutputCharacters, true), (big!.Output.Length, big.Truncated));
    }

    [Fact]
    public async Task A_custom_input_run_works_without_samples_but_follows_the_run_rules()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [new(HiddenInput, "2000000000")], Now);
        contest.AddTophProblem("B", "Remote", "toph-1", "https://toph.co/p/toph-1", Now);
        contest.Publish(Now);
        await SaveAsync(contest);
        _judge0.Results[""] = [FakeJudge0.Status(3, stdout: "0\n")];

        Assert.Equal(CustomRunOutcome.Finished, (await RunCustomAsync(contest, DuringContest, ""))!.Outcome);
        await Assert.ThrowsAsync<DomainException>(() => RunCustomAsync(contest, AfterContest, "1 2"));
        Assert.Null(await RunCustomAsync(contest, DuringContest, "1 2", contest.Problems.Single(p => p.Type == ProblemType.Toph).Id));
        var tooLong = await Assert.ThrowsAsync<DomainException>(() => RunCustomAsync(contest, DuringContest, new string('1', CodeRunService.MaxCustomInputBytes + 1)));
        Assert.Equal("Input must be at most 64 KB.", tooLong.Message);
        Assert.Single(_judge0.Created);
    }

    private async Task<CustomRunResult?> RunCustomAsync(Contest contest, DateTime now, string input, Guid? problemId = null)
    {
        var time = new FixedTime(now);
        var options = FakeJudge0.Options();
        await using var db = Fixture.CreateContext();
        var service = new CodeRunService(db, time, NullLogger<CodeRunService>.Instance, new Judge0Client(new HttpClient(_judge0) { BaseAddress = new Uri("http://judge0.test/") }, options, time), options);
        var internalId = contest.Problems.Single(p => p.Type == ProblemType.Internal).Id;
        return await service.RunCustomAsync(contest.Id, problemId ?? internalId, await StudentAsync(contest), "cpp17", "int main() {}", input, CancellationToken.None);
    }

    private async Task<CodeRunResult?> RunAllAsync(Contest contest, DateTime now, Guid? problemId = null)
    {
        var time = new FixedTime(now);
        var options = FakeJudge0.Options();
        await using var db = Fixture.CreateContext();
        var service = new CodeRunService(db, time, NullLogger<CodeRunService>.Instance, new Judge0Client(new HttpClient(_judge0) { BaseAddress = new Uri("http://judge0.test/") }, options, time), options);
        var internalId = contest.Problems.Single(p => p.Type == ProblemType.Internal).Id;
        return await service.RunAllTestsAsync(contest.Id, problemId ?? internalId, "cpp17", "int main() {}", CancellationToken.None);
    }

    private static Contest RunningContest()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [new(FirstInput, "3", IsSample: true), new(HiddenInput, "2000000000"), new(SecondInput, "12", IsSample: true)], Now);
        contest.AddTophProblem("B", "Remote", "toph-1", "https://toph.co/p/toph-1", Now);
        contest.Publish(Now);
        return contest;
    }

    private async Task<CodeRunResult?> RunAsync(Contest contest, DateTime now, Guid? problemId = null, bool configured = true)
    {
        var time = new FixedTime(now);
        var options = FakeJudge0.Options();
        await using var db = Fixture.CreateContext();
        var service = configured
            ? new CodeRunService(db, time, NullLogger<CodeRunService>.Instance, new Judge0Client(new HttpClient(_judge0) { BaseAddress = new Uri("http://judge0.test/") }, options, time), options)
            : new CodeRunService(db, time, NullLogger<CodeRunService>.Instance);
        var internalId = contest.Problems.Single(p => p.Type == ProblemType.Internal).Id;
        return await service.RunAsync(contest.Id, problemId ?? internalId, await StudentAsync(contest), "cpp17", "int main() {}", CancellationToken.None);
    }

    private async Task<Guid> StudentAsync(Contest contest, Action<ContestRegistration>? change = null)
    {
        if (_student is { } existing)
        {
            return existing;
        }

        var studentId = await AddStudentAsync();
        var registration = ContestRegistration.ForStudent(contest, studentId, DuringRegistration);
        change?.Invoke(registration);
        await using var db = Fixture.CreateContext();
        db.ContestRegistrations.Add(registration);
        await db.SaveChangesAsync();
        _student = studentId;
        return studentId;
    }

    private sealed class FixedTime(DateTime utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(utcNow, TimeSpan.Zero);
    }
}
