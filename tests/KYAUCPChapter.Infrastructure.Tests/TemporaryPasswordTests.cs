using KYAUCPChapter.Infrastructure.Identity;

namespace KYAUCPChapter.Infrastructure.Tests;

public sealed class TemporaryPasswordTests
{
    private const string Allowed = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

    [Fact]
    public void Generated_passwords_are_unambiguous_and_meet_the_password_policy()
    {
        var passwords = Enumerable.Range(0, 200).Select(_ => TemporaryPassword.Generate()).ToList();

        Assert.All(passwords, password =>
        {
            Assert.Equal(10, password.Length);
            Assert.All(password, c => Assert.Contains(c, Allowed));
            Assert.Contains(password, char.IsUpper);
            Assert.Contains(password, char.IsLower);
            Assert.Contains(password, char.IsDigit);
        });
        Assert.True(passwords.Distinct().Count() > 190);
    }
}
