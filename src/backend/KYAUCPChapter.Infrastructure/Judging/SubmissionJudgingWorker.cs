using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Judging;

internal sealed class SubmissionJudgingWorker(
    IServiceScopeFactory scopeFactory,
    IOptions<JudgingOptions> options,
    TimeProvider timeProvider,
    ILogger<SubmissionJudgingWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var recovered = false;
        var nextRemoteCheck = DateTimeOffset.MinValue;
        while (!stoppingToken.IsCancellationRequested)
        {
            var judged = false;
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var processor = scope.ServiceProvider.GetRequiredService<SubmissionProcessor>();
                if (!recovered)
                {
                    await processor.FailInterruptedAsync(stoppingToken);
                    recovered = true;
                }

                judged = await processor.JudgeNextAsync(stoppingToken);
                if (timeProvider.GetUtcNow() >= nextRemoteCheck)
                {
                    await processor.CheckRemoteVerdictsAsync(stoppingToken);
                    nextRemoteCheck = timeProvider.GetUtcNow() + options.Value.RemotePollInterval;
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "The submission judging cycle failed");
                recovered = false;
            }

            if (!judged)
            {
                try
                {
                    await Task.Delay(options.Value.IdleDelay, timeProvider, stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
        }
    }
}
