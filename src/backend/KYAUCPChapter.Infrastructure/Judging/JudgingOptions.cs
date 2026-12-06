namespace KYAUCPChapter.Infrastructure.Judging;

public sealed class JudgingOptions
{
    public const string SectionName = "Judging";

    public TimeSpan IdleDelay { get; set; } = TimeSpan.FromSeconds(2);

    public TimeSpan RemotePollInterval { get; set; } = TimeSpan.FromSeconds(15);

    public TimeSpan RemoteVerdictTimeout { get; set; } = TimeSpan.FromMinutes(30);
}
