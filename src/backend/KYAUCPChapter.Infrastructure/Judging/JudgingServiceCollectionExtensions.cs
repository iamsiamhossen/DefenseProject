using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Judging.Judge0;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging;

public static class JudgingServiceCollectionExtensions
{
    public static IServiceCollection AddJudging(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<JudgingOptions>(configuration.GetSection(JudgingOptions.SectionName));
        services.AddSingleton<RemoteVerdictWaits>();
        services.AddScoped<SubmissionProcessor>();
        services.AddScoped<CodeRunService>();
        services.AddHostedService<SubmissionJudgingWorker>();

        var judge0 = configuration.GetSection(Judge0Options.SectionName);
        if (string.IsNullOrWhiteSpace(judge0[nameof(Judge0Options.BaseUrl)]))
        {
            return services;
        }

        services.AddOptions<Judge0Options>()
            .Bind(judge0)
            .Validate(o => o.BaseUrl is { IsAbsoluteUri: true }, "Judge0:BaseUrl must be an absolute URL.")
            .Validate(o => SubmissionLanguage.All.All(l => o.Languages.TryGetValue(l.Id, out var mapped) && mapped.Id > 0), "Judge0:Languages must map every supported submission language to a Judge0 language ID.")
            .Validate(o => o.WallTimeLimitSeconds >= 1 && o.RunTimeout > TimeSpan.Zero && o.PollInterval >= TimeSpan.Zero, "Judge0 timing settings are invalid.")
            .ValidateOnStart();
        services.AddHttpClient<Judge0Client>((serviceProvider, client) =>
        {
            var settings = serviceProvider.GetRequiredService<IOptions<Judge0Options>>().Value;
            client.BaseAddress = new Uri(settings.BaseUrl!.AbsoluteUri.TrimEnd('/') + "/");
            if (!string.IsNullOrEmpty(settings.AuthToken))
            {
                client.DefaultRequestHeaders.Add(settings.AuthHeader, settings.AuthToken);
            }
        });
        services.AddTransient<Judge0JudgeProvider>();
        services.AddTransient<IJudgeProvider>(serviceProvider => serviceProvider.GetRequiredService<Judge0JudgeProvider>());
        return services;
    }
}
