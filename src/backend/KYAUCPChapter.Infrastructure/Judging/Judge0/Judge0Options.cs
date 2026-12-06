namespace KYAUCPChapter.Infrastructure.Judging.Judge0;

public sealed class Judge0Options
{
    public const string SectionName = "Judge0";

    public Uri? BaseUrl { get; set; }

    public string? AuthToken { get; set; }

    public string AuthHeader { get; set; } = "X-Auth-Token";

    public TimeSpan PollInterval { get; set; } = TimeSpan.FromMilliseconds(500);

    public TimeSpan RunTimeout { get; set; } = TimeSpan.FromMinutes(2);

    public double WallTimeLimitSeconds { get; set; } = 20;

    public Dictionary<string, Judge0Language> Languages { get; set; } = [];
}

public sealed class Judge0Language
{
    public int Id { get; set; }

    public string? CompilerOptions { get; set; }
}
