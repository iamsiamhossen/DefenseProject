using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.API.Auth;

public static class ChangeOrganizerEmailCommand
{
    public const string Name = "change-organizer-email";

    public static async Task<int> RunAsync(IServiceProvider services, string[] args, TextWriter output)
    {
        var currentEmail = ProvisionOrganizerCommand.Option(args, "--email")?.Trim();
        var newEmail = ProvisionOrganizerCommand.Option(args, "--new-email")?.Trim();
        if (string.IsNullOrEmpty(currentEmail) || string.IsNullOrEmpty(newEmail) || newEmail.Length > FieldLengths.Email || !new EmailAddressAttribute().IsValid(newEmail))
        {
            await output.WriteLineAsync($"Usage: {Name} --email <current email> --new-email <new email>");
            return 2;
        }

        await using var scope = services.CreateAsyncScope();
        var accounts = scope.ServiceProvider.GetRequiredService<AccountService>();
        var (result, organizer) = await accounts.ChangeOrganizerEmailAsync(currentEmail, newEmail, CancellationToken.None);
        if (!result.Succeeded)
        {
            foreach (var error in result.Errors)
            {
                await output.WriteLineAsync(error.Description);
            }

            return 1;
        }

        scope.ServiceProvider.GetRequiredService<ILoggerFactory>()
            .CreateLogger(typeof(ChangeOrganizerEmailCommand))
            .LogInformation("Organizer {UserId} email changed with the server command", organizer!.Id);
        await output.WriteLineAsync($"Email changed to {newEmail}. The organizer now signs in with the new email; other devices are signed out within a minute.");
        return 0;
    }
}
