using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.API.Auth;

public static class ResetOrganizerPasswordCommand
{
    public const string Name = "reset-organizer-password";

    public static async Task<int> RunAsync(IServiceProvider services, string[] args, Func<string, string?> readSecret, TextWriter output)
    {
        var email = ProvisionOrganizerCommand.Option(args, "--email")?.Trim();
        if (string.IsNullOrEmpty(email))
        {
            await output.WriteLineAsync($"Usage: {Name} --email <email>");
            return 2;
        }

        var password = readSecret("New password: ");
        if (string.IsNullOrEmpty(password) || password != readSecret("Confirm new password: "))
        {
            await output.WriteLineAsync("The passwords are empty or do not match.");
            return 2;
        }

        await using var scope = services.CreateAsyncScope();
        var accounts = scope.ServiceProvider.GetRequiredService<AccountService>();
        var (result, organizer) = await accounts.ResetOrganizerPasswordAsync(email, password);
        if (!result.Succeeded)
        {
            foreach (var error in result.Errors)
            {
                await output.WriteLineAsync(error.Description);
            }

            return 1;
        }

        scope.ServiceProvider.GetRequiredService<ILoggerFactory>()
            .CreateLogger(typeof(ResetOrganizerPasswordCommand))
            .LogInformation("Organizer {UserId} password reset with the server command", organizer!.Id);
        await output.WriteLineAsync($"Password reset for {organizer.Email}. Other devices signed in to this account are signed out within a minute.");
        return 0;
    }
}
