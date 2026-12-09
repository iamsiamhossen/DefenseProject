using System.Text.Json.Serialization;
using KYAUCPChapter.API.Auth;
using KYAUCPChapter.API.Errors;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.API.Submissions;
using KYAUCPChapter.Infrastructure;
using KYAUCPChapter.Infrastructure.Judging;
using KYAUCPChapter.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddInfrastructure(
    builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Connection string 'Default' is not configured."));
builder.Services.AddJudging(builder.Configuration);
builder.Services.AddApiSecurity(builder.Configuration);
builder.Services.AddSubmissionRateLimit(builder.Configuration);
builder.Services
    .AddControllers(options =>
    {
        options.Filters.Add<ValidateAntiforgeryTokenFilter>();
        options.Filters.Add<RequirePasswordChangeFilter>();
    })
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddHealthChecks().AddDbContextCheck<AppDbContext>();

var app = builder.Build();

if (args is [ProvisionOrganizerCommand.Name, ..])
{
    return await ProvisionOrganizerCommand.RunAsync(app.Services, args[1..], ProvisionOrganizerCommand.ReadConsoleSecret, Console.Out);
}

if (args is [ChangeOrganizerEmailCommand.Name, ..])
{
    return await ChangeOrganizerEmailCommand.RunAsync(app.Services, args[1..], Console.Out);
}

if (args is [OrganizerAccessCommand.RemoveName or OrganizerAccessCommand.RestoreName, ..])
{
    return await OrganizerAccessCommand.RunAsync(app.Services, args[1..], args[0] == OrganizerAccessCommand.RestoreName, Console.Out);
}

if (args is [ResetOrganizerPasswordCommand.Name, ..])
{
    return await ResetOrganizerPasswordCommand.RunAsync(app.Services, args[1..], ProvisionOrganizerCommand.ReadConsoleSecret, Console.Out);
}

app.UseExceptionHandler(new ExceptionHandlerOptions
{
    StatusCodeSelector = exception => exception is BadHttpRequestException badRequest
        ? badRequest.StatusCode
        : StatusCodes.Status500InternalServerError
});
app.UseStatusCodePages();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseHttpsRedirection();
app.Use((context, next) =>
{
    var headers = context.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers.XFrameOptions = "DENY";
    headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
    headers["Referrer-Policy"] = "no-referrer";
    return next(context);
});
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();

await app.RunAsync();
return 0;
