using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging.Judge0;

public sealed record Judge0RunRequest(Judge0Language Language, string SourceCode, string Stdin, string? ExpectedOutput, int TimeLimitMs, int MemoryLimitKb);

public sealed record Judge0RunResult(int StatusId, string? StatusDescription, string? Time, double? Memory, string? Stdout, string? Stderr, string? CompileOutput);

public sealed class Judge0Exception(string message) : Exception(message);

public sealed class Judge0Client(HttpClient http, IOptions<Judge0Options> options, TimeProvider timeProvider)
{
    public const int InQueue = 1;
    public const int Processing = 2;
    public const int Accepted = 3;
    public const int WrongAnswer = 4;
    public const int TimeLimitExceeded = 5;
    public const int CompilationError = 6;
    public const string CompilationTimedOutMessage = "Compilation time limit exceeded.";
    private const int MaxErrorDetailLength = 300;

    public async Task<Judge0RunResult> RunAsync(Judge0RunRequest request, string fields, string runName, CancellationToken cancellationToken)
    {
        var settings = options.Value;
        using var content = JsonContent.Create(new
        {
            source_code = Encode(request.SourceCode),
            language_id = request.Language.Id,
            compiler_options = request.Language.CompilerOptions,
            stdin = Encode(request.Stdin),
            expected_output = request.ExpectedOutput is null ? null : Encode(request.ExpectedOutput),
            cpu_time_limit = request.TimeLimitMs / 1000.0,
            wall_time_limit = settings.WallTimeLimitSeconds,
            memory_limit = request.MemoryLimitKb
        });
        await content.LoadIntoBufferAsync(cancellationToken);
        using var created = await http.PostAsync("submissions?base64_encoded=true&wait=false", content, cancellationToken);
        await EnsureSuccessAsync(created, $"creating {runName}", cancellationToken);
        var token = (await created.Content.ReadFromJsonAsync<CreatedSubmission>(cancellationToken))?.Token;
        if (string.IsNullOrWhiteSpace(token))
        {
            throw new Judge0Exception($"Judge0 returned no submission token for {runName}.");
        }

        var deadline = timeProvider.GetUtcNow() + settings.RunTimeout;
        while (true)
        {
            await Task.Delay(settings.PollInterval, timeProvider, cancellationToken);
            using var response = await http.GetAsync($"submissions/{Uri.EscapeDataString(token)}?base64_encoded=true&fields={fields}", cancellationToken);
            await EnsureSuccessAsync(response, $"reading {runName}", cancellationToken);
            var result = await response.Content.ReadFromJsonAsync<RawResult>(cancellationToken);
            if (result?.Status is null)
            {
                throw new Judge0Exception($"Judge0 returned no status for {runName}.");
            }

            if (result.Status.Id is not (InQueue or Processing))
            {
                return new Judge0RunResult(result.Status.Id, result.Status.Description, result.Time, result.Memory, Decode(result.Stdout), Decode(result.Stderr), Decode(result.CompileOutput));
            }

            if (timeProvider.GetUtcNow() >= deadline)
            {
                throw new Judge0Exception($"Judge0 did not finish {runName} within {settings.RunTimeout.TotalSeconds:0} seconds.");
            }
        }
    }

    public static bool IsRuntimeError(int statusId) => statusId is >= 7 and <= 12;

    public static int? ParseTimeMs(string? seconds) =>
        double.TryParse(seconds, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var value) ? (int)Math.Round(value * 1000) : null;

    public static int? MemoryKb(double? memory) => memory is { } value ? (int)Math.Ceiling(value) : null;

    private static async Task EnsureSuccessAsync(HttpResponseMessage response, string action, CancellationToken cancellationToken)
    {
        if (response.IsSuccessStatusCode)
        {
            return;
        }

        var body = (await response.Content.ReadAsStringAsync(cancellationToken)).Trim();
        var detail = body.Length == 0 ? string.Empty : $": {(body.Length <= MaxErrorDetailLength ? body : body[..MaxErrorDetailLength])}";
        throw new Judge0Exception($"Judge0 returned HTTP {(int)response.StatusCode} when {action}{detail}");
    }

    private static string Encode(string text) => Convert.ToBase64String(Encoding.UTF8.GetBytes(text));

    private static string? Decode(string? base64)
    {
        if (base64 is null)
        {
            return null;
        }

        try
        {
            return Encoding.UTF8.GetString(Convert.FromBase64String(base64));
        }
        catch (FormatException)
        {
            return base64;
        }
    }

    private sealed record CreatedSubmission(string? Token);

    private sealed record RawStatus(int Id, string? Description);

    private sealed record RawResult(RawStatus? Status, string? Time, double? Memory, string? Stdout, string? Stderr, [property: JsonPropertyName("compile_output")] string? CompileOutput);
}
