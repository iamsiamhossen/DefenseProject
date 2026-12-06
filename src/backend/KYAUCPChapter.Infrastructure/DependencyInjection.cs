using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace KYAUCPChapter.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, string connectionString)
    {
        services.AddDbContext<AppDbContext>(options => options.UseMySQL(connectionString));
        services.TryAddSingleton(TimeProvider.System);
        services.AddScoped<ContestParticipationService>();
        services.AddScoped<ContestManagementService>();
        services.AddScoped<ContestQueries>();
        services.AddScoped<ProblemManagementService>();
        services.AddScoped<ProblemQueries>();
        services.AddScoped<ParticipationQueries>();
        services.AddScoped<ParticipantProblemQueries>();
        services.AddScoped<SubmissionService>();
        services.AddScoped<SignalService>();
        services.AddScoped<SubmissionQueries>();
        services.AddScoped<SubmissionReviewService>();
        services.AddScoped<ScoreboardService>();
        services.AddScoped<ContestHistoryQueries>();
        services.AddScoped<LeaderboardQueries>();
        services.AddScoped<ClarificationService>();
        services.AddScoped<ParticipantAdministration>();
        services.AddScoped<LiveOperationsQueries>();
        services.AddScoped<ClarificationQueries>();
        services.AddScoped<NoticeService>();
        services.AddScoped<BlogService>();
        services.AddScoped<PracticeQueries>();
        services.AddScoped<JudgeQueueQueries>();
        services.AddScoped<AccountService>();
        services.AddScoped<StudentDirectory>();
        services.AddScoped<OrganizerDirectory>();
        services.AddScoped<OrganizerOverviewQueries>();
        return services;
    }
}
