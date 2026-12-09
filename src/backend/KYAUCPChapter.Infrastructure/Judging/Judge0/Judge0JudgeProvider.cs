using System.Text.Json;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging.Judge0;

public sealed class Judge0JudgeProvider(Judge0Client client, IOptions<Judge0Options> options) : IJudgeProvider
{
    public ProblemType ProblemType => ProblemType.Internal;

    public async Task<JudgeOutcome> SubmitAsync(JudgeRequest request, CancellationToken cancellationToken)
    {
        if (!options.Value.Languages.TryGetValue(request.Language, out var language))
        {
            return Failure($"Judge0 has no language mapping for '{request.Language}'.");
        }

        if (request.Problem is not { TimeLimitMs: { } timeLimitMs, MemoryLimitKb: { } memoryLimitKb })
        {
            return Failure("The problem has no time or memory limit.");
        }

        var testCases = request.Problem.TestCases.OrderBy(t => t.Position).ToList();
        if (testCases.Count == 0)
        {
            return Failure("The problem has no test cases.");
        }

        int? maxTimeMs = null;
        int? maxMemoryKb = null;
        for (var index = 0; index < testCases.Count; index++)
        {
            var testCase = testCases[index];
            var testNumber = index + 1;
            Judge0RunResult result;
            try
            {
                result = await client.RunAsync(
                    new Judge0RunRequest(language, request.SourceCode, testCase.Input, timeLimitMs, memoryLimitKb),
                    "status,time,memory,stdout,compile_output",
                    $"test {testNumber}",
                    cancellationToken);
            }
            catch (Judge0Exception exception)
            {
                return Failure(exception.Message);
            }
            catch (Exception exception) when (exception is HttpRequestException or JsonException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
            {
                return Failure($"Judge0 could not be reached on test {testNumber}: {exception.Message}");
            }

            maxTimeMs = Max(maxTimeMs, Judge0Client.ParseTimeMs(result.Time));
            maxMemoryKb = Max(maxMemoryKb, Judge0Client.MemoryKb(result.Memory));
            if (result.StatusId == Judge0Client.Accepted)
            {
                if (request.Problem.OutputChecking.Accepts(testCase.ExpectedOutput, result.Stdout ?? string.Empty))
                {
                    continue;
                }

                return new JudgeOutcome.Judged(Verdict.WrongAnswer, maxTimeMs, maxMemoryKb, testNumber);
            }

            if (result.StatusId == Judge0Client.CompilationError && result.CompileOutput?.Trim() == Judge0Client.CompilationTimedOutMessage)
            {
                return Failure($"Judge0 ran out of time compiling the code on test {testNumber} (the judge was overloaded). Retry the submission.");
            }

            Verdict? verdict = result.StatusId switch
            {
                Judge0Client.WrongAnswer => Verdict.WrongAnswer,
                Judge0Client.TimeLimitExceeded => Verdict.TimeLimitExceeded,
                Judge0Client.CompilationError => Verdict.CompilationError,
                var id when Judge0Client.IsRuntimeError(id) => result.Memory >= memoryLimitKb ? Verdict.MemoryLimitExceeded : Verdict.RuntimeError,
                _ => null
            };
            if (verdict is null)
            {
                return Failure($"Judge0 reported '{result.StatusDescription}' (status {result.StatusId}) on test {testNumber}.");
            }

            return new JudgeOutcome.Judged(verdict.Value, maxTimeMs, maxMemoryKb, verdict == Verdict.CompilationError ? null : testNumber);
        }

        return new JudgeOutcome.Judged(Verdict.Accepted, maxTimeMs, maxMemoryKb);
    }

    private static int? Max(int? current, int? value) => value is null ? current : current is null ? value : Math.Max(current.Value, value.Value);

    private static JudgeOutcome.ProviderFailure Failure(string reason) => new(reason);
}
