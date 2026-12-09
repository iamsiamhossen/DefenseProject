using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.API.Auth;

public static class OrganizerAccessCommand
{
    public const string RemoveName = "remove-organizer";

    public const string RestoreName = "restore-organizer";

    public static async Task<int> RunAsync(IServiceProvider services, string[] args, bool restore, TextWriter output)
    {
        var name = restore ? RestoreName : RemoveName;
        var email = ProvisionOrganizerCommand.Option(args, "--email")?.Trim();
        if (string.IsNullOrEmpty(email))
        {
            await output.WriteLineAsync($"Usage: {name} --email <email>");
            return 2;
        }

        await using var scope = services.CreateAsyncScope();
        var accounts = scope.ServiceProvider.GetRequiredService<AccountService>();
        var (result, organizer) = restore ? await accounts.RestoreOrganizerAsync(email) : await accounts.RemoveOrganizerAsync(email);
        if (!result.Succeeded)
        {
            foreach (var error in result.Errors)
            {
                await output.WriteLineAsync(error.Description);
            }

            return 1;
        }

        scope.ServiceProvider.GetRequiredService<ILoggerFactory>()
            .CreateLogger(typeof(OrganizerAccessCommand))
            .LogInformation(restore ? "Organizer {UserId} restored with the server command" : "Organizer {UserId} removed with the server command", organizer!.Id);
        await output.WriteLineAsync(restore
            ? $"Organizer {organizer.Email} restored. They can sign in again with their existing password."
            : $"Organizer {organizer.Email} removed. They can no longer sign in, and devices already signed in are signed out within a minute. Their notices, posts and answers keep their name. To undo, run {RestoreName} --email {organizer.Email}.");
        return 0;
    }
}
