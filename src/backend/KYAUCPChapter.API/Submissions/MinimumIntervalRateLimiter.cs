using System.Threading.RateLimiting;

namespace KYAUCPChapter.API.Submissions;

public sealed class MinimumIntervalRateLimiter(TimeSpan interval, TimeProvider timeProvider) : RateLimiter
{
    private readonly Lock gate = new();
    private DateTimeOffset? lastAccepted;
    private long successfulLeases;
    private long failedLeases;

    public override TimeSpan? IdleDuration
    {
        get
        {
            lock (gate)
            {
                if (lastAccepted is not { } last)
                {
                    return TimeSpan.Zero;
                }

                var elapsed = timeProvider.GetUtcNow() - last;
                return elapsed < interval ? null : elapsed - interval;
            }
        }
    }

    public override RateLimiterStatistics GetStatistics()
    {
        lock (gate)
        {
            return new RateLimiterStatistics
            {
                CurrentAvailablePermits = Wait(timeProvider.GetUtcNow()) is null ? 1 : 0,
                CurrentQueuedCount = 0,
                TotalSuccessfulLeases = successfulLeases,
                TotalFailedLeases = failedLeases
            };
        }
    }

    protected override RateLimitLease AttemptAcquireCore(int permitCount)
    {
        ArgumentOutOfRangeException.ThrowIfGreaterThan(permitCount, 1);
        lock (gate)
        {
            var now = timeProvider.GetUtcNow();
            if (Wait(now) is { } wait)
            {
                failedLeases++;
                return new Lease(false, wait);
            }

            if (permitCount == 1)
            {
                lastAccepted = now;
            }

            successfulLeases++;
            return new Lease(true, null);
        }
    }

    protected override ValueTask<RateLimitLease> AcquireAsyncCore(int permitCount, CancellationToken cancellationToken) =>
        ValueTask.FromResult(AttemptAcquireCore(permitCount));

    private TimeSpan? Wait(DateTimeOffset now) =>
        lastAccepted is { } last && now - last < interval ? interval - (now - last) : null;

    private sealed class Lease(bool acquired, TimeSpan? retryAfter) : RateLimitLease
    {
        public override bool IsAcquired => acquired;

        public override IEnumerable<string> MetadataNames => retryAfter is null ? [] : [MetadataName.RetryAfter.Name];

        public override bool TryGetMetadata(string metadataName, out object? metadata)
        {
            metadata = retryAfter is { } wait && metadataName == MetadataName.RetryAfter.Name ? wait : null;
            return metadata is not null;
        }
    }
}
