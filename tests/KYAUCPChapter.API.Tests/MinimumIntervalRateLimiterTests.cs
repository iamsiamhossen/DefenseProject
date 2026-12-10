using System.Threading.RateLimiting;
using KYAUCPChapter.API.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class MinimumIntervalRateLimiterTests
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    [Theory]
    [InlineData(300)]
    [InlineData(4_999)]
    public void A_second_request_inside_the_interval_is_refused_with_the_remaining_wait(int afterMs)
    {
        var time = new MutableTime(new DateTimeOffset(2030, 1, 6, 3, 0, 4, 900, TimeSpan.Zero));
        using var limiter = new MinimumIntervalRateLimiter(Interval, time);

        Assert.True(limiter.AttemptAcquire().IsAcquired);
        time.Advance(TimeSpan.FromMilliseconds(afterMs));
        using var refused = limiter.AttemptAcquire();

        Assert.False(refused.IsAcquired);
        Assert.True(refused.TryGetMetadata(MetadataName.RetryAfter, out var wait));
        Assert.Equal(Interval - TimeSpan.FromMilliseconds(afterMs), wait);
    }

    [Fact]
    public void The_interval_is_counted_from_the_last_accepted_request_not_from_a_fixed_tick()
    {
        var time = new MutableTime(new DateTimeOffset(2030, 1, 6, 3, 0, 4, 900, TimeSpan.Zero));
        using var limiter = new MinimumIntervalRateLimiter(Interval, time);

        Assert.True(limiter.AttemptAcquire().IsAcquired);
        for (var i = 0; i < 49; i++)
        {
            time.Advance(TimeSpan.FromMilliseconds(100));
            Assert.False(limiter.AttemptAcquire().IsAcquired);
        }

        time.Advance(TimeSpan.FromMilliseconds(100));
        Assert.True(limiter.AttemptAcquire().IsAcquired);
        time.Advance(TimeSpan.FromMilliseconds(100));
        Assert.False(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void Refused_requests_do_not_extend_the_wait()
    {
        var time = new MutableTime(DateTimeOffset.UnixEpoch);
        using var limiter = new MinimumIntervalRateLimiter(TimeSpan.FromSeconds(10), time);

        Assert.True(limiter.AttemptAcquire().IsAcquired);
        time.Advance(TimeSpan.FromSeconds(9));
        Assert.False(limiter.AttemptAcquire().IsAcquired);
        time.Advance(TimeSpan.FromSeconds(1));

        Assert.True(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void The_limiter_is_not_idle_while_a_wait_is_running()
    {
        var time = new MutableTime(DateTimeOffset.UnixEpoch);
        using var limiter = new MinimumIntervalRateLimiter(TimeSpan.FromSeconds(30), time);

        limiter.AttemptAcquire().Dispose();
        time.Advance(TimeSpan.FromSeconds(29));
        Assert.Null(limiter.IdleDuration);

        time.Advance(TimeSpan.FromSeconds(12));
        Assert.Equal(TimeSpan.FromSeconds(11), limiter.IdleDuration);
    }

    private sealed class MutableTime(DateTimeOffset now) : TimeProvider
    {
        private DateTimeOffset current = now;

        public void Advance(TimeSpan by) => current += by;

        public override DateTimeOffset GetUtcNow() => current;
    }
}
