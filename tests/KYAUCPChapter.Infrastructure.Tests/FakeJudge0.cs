using System.Net;
using System.Text;
using System.Text.Json;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Tests;

public sealed class FakeJudge0 : HttpMessageHandler
{
    private readonly Dictionary<string, string> _stdinByToken = [];
    private readonly Dictionary<string, int> _polls = [];

    public Dictionary<string, object[]> Results { get; } = [];

    public List<JsonElement> Created { get; } = [];

    public List<string> Requests { get; } = [];

    public List<string?> AuthTokens { get; } = [];

    public List<long?> CreateContentLengths { get; } = [];

    public HttpStatusCode CreateStatus { get; set; } = HttpStatusCode.Created;

    public string? CreateBody { get; set; }

    public Exception? Throw { get; set; }

    public static object Status(int id, string? time = null, double? memory = null, string? description = null, string? stdout = null, string? stderr = null, string? compileOutput = null) =>
        new
        {
            status = new { id, description = description ?? $"Status {id}" },
            time,
            memory,
            stdout = Encode(stdout),
            stderr = Encode(stderr),
            compile_output = Encode(compileOutput)
        };

    public static string Decode(JsonElement body, string property) =>
        Encoding.UTF8.GetString(Convert.FromBase64String(body.GetProperty(property).GetString()!));

    public static IOptions<Judge0Options> Options(TimeSpan? runTimeout = null) =>
        Microsoft.Extensions.Options.Options.Create(new Judge0Options
        {
            PollInterval = TimeSpan.Zero,
            RunTimeout = runTimeout ?? TimeSpan.FromMinutes(1),
            Languages = new()
            {
                ["cpp17"] = new Judge0Language { Id = 54, CompilerOptions = "-std=c++17" },
                ["python3"] = new Judge0Language { Id = 71 }
            }
        });

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add($"{request.Method} {request.RequestUri}");
        AuthTokens.Add(request.Headers.TryGetValues("X-Auth-Token", out var values) ? values.Single() : null);
        if (Throw is not null)
        {
            throw Throw;
        }

        if (request.Method == HttpMethod.Post)
        {
            CreateContentLengths.Add(request.Content!.Headers.ContentLength);
            var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken)).RootElement.Clone();
            Created.Add(body);
            if (CreateStatus != HttpStatusCode.Created)
            {
                return new HttpResponseMessage(CreateStatus) { Content = new StringContent(CreateBody ?? string.Empty) };
            }

            var token = $"token-{Created.Count}";
            _stdinByToken[token] = Decode(body, "stdin");
            return Json(HttpStatusCode.Created, new { token });
        }

        var requested = request.RequestUri!.AbsolutePath.Split('/')[^1];
        var results = Results[_stdinByToken[requested]];
        var poll = _polls.GetValueOrDefault(requested);
        _polls[requested] = poll + 1;
        return Json(HttpStatusCode.OK, results[Math.Min(poll, results.Length - 1)]);
    }

    private static string? Encode(string? text) => text is null ? null : Convert.ToBase64String(Encoding.UTF8.GetBytes(text));

    private static HttpResponseMessage Json(HttpStatusCode status, object body) =>
        new(status) { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };
}
