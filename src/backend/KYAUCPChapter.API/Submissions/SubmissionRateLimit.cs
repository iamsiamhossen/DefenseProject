using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace KYAUCPChapter.API.Submissions;

public static class SubmissionRateLimit
{
    public const string PolicyName = "submissions";
    public const string RunPolicyName = "runs";
    public const string ClarificationPolicyName = "clarifications";
    public const string AccountPolicyName = "accounts";

    public static readonly TimeSpan Period = TimeSpan.FromSeconds(10);
    public static readonly TimeSpan RunPeriod = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan ClarificationPeriod = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan AccountPeriod = TimeSpan.FromMinutes(1);
    public const string AccountLimitSetting = "RateLimits:AccountRequestsPerMinute";
    public const int DefaultAccountRequestsPerPeriod = 300;

    private static readonly Dictionary<string, (TimeSpan Period, string Title, string Detail)> Policies = new()
    {
        [PolicyName] = (Period, "Too many submissions", "You can submit once every 10 seconds. Wait a moment and try again."),
        [RunPolicyName] = (RunPeriod, "Too many runs", "You can run code once every 5 seconds. Wait a moment and try again."),
        [ClarificationPolicyName] = (ClarificationPeriod, "Too many questions", "You can send a question once every 30 seconds. Wait a moment and try again."),
        [AccountPolicyName] = (AccountPeriod, "Too many attempts", "Too many sign-in or account requests from this network. Wait a minute and try again.")
    };

    public static IServiceCollection AddSubmissionRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        var accountLimit = configuration.GetValue(AccountLimitSetting, DefaultAccountRequestsPerPeriod);
        return services.AddRateLimiter(options =>
        {
            foreach (var (name, policy) in Policies.Where(p => p.Key != AccountPolicyName))
            {
                options.AddPolicy(name, context => PerUser(context, policy.Period));
            }

            options.AddPolicy(AccountPolicyName, context => PerNetworkAddress(context, accountLimit));

            options.OnRejected = async (context, cancellationToken) =>
            {
                var name = context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName ?? PolicyName;
                var policy = Policies.GetValueOrDefault(name, Policies[PolicyName]);
                var retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait) ? wait : policy.Period;
                var response = context.HttpContext.Response;
                response.StatusCode = StatusCodes.Status429TooManyRequests;
                response.Headers.RetryAfter = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                await context.HttpContext.RequestServices.GetRequiredService<IProblemDetailsService>().WriteAsync(new ProblemDetailsContext
                {
                    HttpContext = context.HttpContext,
                    ProblemDetails =
                    {
                        Status = StatusCodes.Status429TooManyRequests,
                        Title = policy.Title,
                        Detail = policy.Detail
                    }
                });
            };
        });
    }

    private static RateLimitPartition<string> PerUser(HttpContext context, TimeSpan period) =>
        RateLimitPartition.GetTokenBucketLimiter(
            context.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty,
            _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = 1,
                TokensPerPeriod = 1,
                ReplenishmentPeriod = period,
                QueueLimit = 0,
                AutoReplenishment = true
            });

    private static RateLimitPartition<string> PerNetworkAddress(HttpContext context, int permitLimit) =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? string.Empty,
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = AccountPeriod,
                QueueLimit = 0,
                AutoReplenishment = true
            });
}
