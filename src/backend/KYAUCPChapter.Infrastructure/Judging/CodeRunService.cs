using System.Text;
using System.Text.Json;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging;

public enum TestRunOutcome
{
    Passed,
    WrongAnswer,
    TimeLimitExceeded,
    MemoryLimitExceeded,
    RuntimeError
}

public sealed record TestRunResult(
    int Number,
    TestRunOutcome Outcome,
    string Input,
    string ExpectedOutput,
    string Output,
    string ErrorOutput,
    int? TimeMs,
    int? MemoryKb,
    bool Truncated);

public sealed record CodeRunResult(bool CompilationError, string CompilerOutput, IReadOnlyList<TestRunResult> Tests);

public enum CustomRunOutcome
{
    Finished,
    TimeLimitExceeded,
    MemoryLimitExceeded,
    RuntimeError
}

public sealed record CustomRunResult(
    bool CompilationError,
    string CompilerOutput,
    CustomRunOutcome? Outcome,
    string Output,
    string ErrorOutput,
    int? TimeMs,
    int? MemoryKb,
    bool Truncated);

public sealed class CodeRunUnavailableException(string message) : Exception(message);

public sealed class CodeRunService(
    AppDbContext db,
    TimeProvider timeProvider,
    ILogger<CodeRunService> logger,
    Judge0Client? judge0 = null,
    IOptions<Judge0Options>? judge0Options = null)
{
    public const int MaxOutputCharacters = 64 * 1024;
    public const int MaxCustomInputBytes = 64 * 1024;
    public const string UnavailableMessage = "Running code isn't available right now. Try again later, or submit your solution.";
    private const string RetryMessage = "The judge couldn't run your code. Try again in a moment.";

    public async Task<CodeRunResult?> RunAsync(Guid contestId, Guid problemId, Guid userId, string language, string sourceCode, CancellationToken cancellationToken)
    {
        var problem = await FindRunnableProblemAsync(contestId, problemId, userId, cancellationToken);
        if (problem is null)
        {
            return null;
        }

        var openTests = problem.TestCases.Where(t => t.IsSample).OrderBy(t => t.Position).ToList();
        if (openTests.Count == 0)
        {
            throw new DomainException("This problem has no open test cases to run. Submit your solution to have it judged.");
        }

        return await ExecuteAsync(problem, openTests.Select((test, index) => (index + 1, test)).ToList(), language, sourceCode, cancellationToken);
    }

    public async Task<CustomRunResult?> RunCustomAsync(Guid contestId, Guid problemId, Guid userId, string language, string sourceCode, string input, CancellationToken cancellationToken)
    {
        if (Encoding.UTF8.GetByteCount(input) > MaxCustomInputBytes)
        {
            throw new DomainException("Input must be at most 64 KB.");
        }

        var problem = await FindRunnableProblemAsync(contestId, problemId, userId, cancellationToken);
        if (problem is null)
        {
            return null;
        }

        var result = await RunOnJudge0Async(problem, new Judge0RunRequest(Judge0LanguageFor(language), sourceCode, input, null, problem.TimeLimitMs!.Value, problem.MemoryLimitKb!.Value), "custom input", cancellationToken);
        if (result.StatusId == Judge0Client.CompilationError)
        {
            return new CustomRunResult(true, Limit(result.CompileOutput).Text, null, string.Empty, string.Empty, null, null, false);
        }

        CustomRunOutcome? outcome = result.StatusId switch
        {
            Judge0Client.Accepted => CustomRunOutcome.Finished,
            Judge0Client.TimeLimitExceeded => CustomRunOutcome.TimeLimitExceeded,
            var id when Judge0Client.IsRuntimeError(id) => result.Memory >= problem.MemoryLimitKb ? CustomRunOutcome.MemoryLimitExceeded : CustomRunOutcome.RuntimeError,
            _ => null
        };
        if (outcome is null)
        {
            logger.LogWarning("Judge0 reported {Status} ({StatusId}) for a custom input run on problem {ProblemId}", result.StatusDescription, result.StatusId, problem.Id);
            throw new CodeRunUnavailableException(RetryMessage);
        }

        var (output, outputCut) = Limit(result.Stdout);
        var (errors, errorsCut) = Limit(result.Stderr);
        return new CustomRunResult(false, string.Empty, outcome, output, errors, Judge0Client.ParseTimeMs(result.Time), Judge0Client.MemoryKb(result.Memory), outputCut || errorsCut);
    }

    private async Task<Problem?> FindRunnableProblemAsync(Guid contestId, Guid problemId, Guid userId, CancellationToken cancellationToken)
    {
        var contest = await db.Contests.AsNoTracking().Include(c => c.Problems).ThenInclude(p => p.TestCases).SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        var problem = contest?.Problems.SingleOrDefault(p => p.Id == problemId && p.Type == ProblemType.Internal);
        if (contest is null || problem is null)
        {
            return null;
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        if (!contest.AcceptsSubmissions(now) && !contest.IsOpenForPractice(now))
        {
            throw new DomainException("You can run code while the contest is running, or for practice once the final standings are published.");
        }

        if (contest.AcceptsSubmissions(now))
        {
            await db.EnsureAccountEnabledAsync(userId, cancellationToken);
            var registration = await db.ContestRegistrations.AsNoTracking().ForParticipant(db, contestId, userId).SingleOrDefaultAsync(cancellationToken)
                ?? throw new DomainException("You aren't registered for this contest.");
            registration.EnsureActive();
        }
        else
        {
            await db.EnsureStudentApprovedAsync(userId, cancellationToken);
        }

        return problem;
    }

    public async Task<CodeRunResult?> RunAllTestsAsync(Guid contestId, Guid problemId, string language, string sourceCode, CancellationToken cancellationToken)
    {
        var problem = await db.Set<Problem>().AsNoTracking().Include(p => p.TestCases)
            .SingleOrDefaultAsync(p => p.Id == problemId && p.ContestId == contestId && p.Type == ProblemType.Internal, cancellationToken);
        if (problem is null)
        {
            return null;
        }

        if (problem.TestCases.Count == 0)
        {
            throw new DomainException("This problem has no test cases yet. Add test cases before testing a solution.");
        }

        var tests = problem.TestCases.OrderBy(t => t.Position).Select(test => (test.Position, test)).ToList();
        return await ExecuteAsync(problem, tests, language, sourceCode, cancellationToken);
    }

    private async Task<CodeRunResult> ExecuteAsync(Problem problem, IReadOnlyList<(int Number, TestCase Test)> tests, string language, string sourceCode, CancellationToken cancellationToken)
    {
        var judge0Language = Judge0LanguageFor(language);
        var results = new List<TestRunResult>();
        foreach (var (number, test) in tests)
        {
            var result = await RunOnJudge0Async(
                problem,
                new Judge0RunRequest(judge0Language, sourceCode, test.Input, test.ExpectedOutput, problem.TimeLimitMs!.Value, problem.MemoryLimitKb!.Value),
                $"test {number}",
                cancellationToken);

            if (result.StatusId == Judge0Client.CompilationError)
            {
                return new CodeRunResult(true, Limit(result.CompileOutput).Text, []);
            }

            var expectsNoOutput = string.IsNullOrWhiteSpace(test.ExpectedOutput);
            TestRunOutcome? outcome = result.StatusId switch
            {
                Judge0Client.Accepted => TestRunOutcome.Passed,
                Judge0Client.WrongAnswer when expectsNoOutput && string.IsNullOrEmpty(result.Stdout) => TestRunOutcome.Passed,
                Judge0Client.WrongAnswer => TestRunOutcome.WrongAnswer,
                Judge0Client.TimeLimitExceeded => TestRunOutcome.TimeLimitExceeded,
                var id when Judge0Client.IsRuntimeError(id) => result.Memory >= problem.MemoryLimitKb ? TestRunOutcome.MemoryLimitExceeded : TestRunOutcome.RuntimeError,
                _ => null
            };
            if (outcome is null)
            {
                logger.LogWarning("Judge0 reported {Status} ({StatusId}) for a test run on problem {ProblemId}", result.StatusDescription, result.StatusId, problem.Id);
                throw new CodeRunUnavailableException(RetryMessage);
            }

            var (input, inputCut) = Limit(test.Input);
            var (expected, expectedCut) = Limit(test.ExpectedOutput);
            var (output, outputCut) = Limit(result.Stdout);
            var (errors, errorsCut) = Limit(result.Stderr);
            results.Add(new TestRunResult(
                number,
                outcome.Value,
                input,
                expected,
                output,
                errors,
                Judge0Client.ParseTimeMs(result.Time),
                Judge0Client.MemoryKb(result.Memory),
                inputCut || expectedCut || outputCut || errorsCut));
        }

        return new CodeRunResult(false, string.Empty, results);
    }

    private Judge0Language Judge0LanguageFor(string language) =>
        judge0 is not null && judge0Options is not null && judge0Options.Value.Languages.TryGetValue(language, out var judge0Language)
            ? judge0Language
            : throw new CodeRunUnavailableException(UnavailableMessage);

    private async Task<Judge0RunResult> RunOnJudge0Async(Problem problem, Judge0RunRequest request, string runName, CancellationToken cancellationToken)
    {
        try
        {
            return await judge0!.RunAsync(request, "status,time,memory,stdout,stderr,compile_output", runName, cancellationToken);
        }
        catch (Exception exception) when (exception is Judge0Exception or HttpRequestException or JsonException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(exception, "A {RunName} run for problem {ProblemId} could not be completed by Judge0", runName, problem.Id);
            throw new CodeRunUnavailableException(RetryMessage);
        }
    }

    private static (string Text, bool Truncated) Limit(string? text) =>
        text is null ? (string.Empty, false)
        : text.Length <= MaxOutputCharacters ? (text, false)
        : (text[..MaxOutputCharacters], true);
}
