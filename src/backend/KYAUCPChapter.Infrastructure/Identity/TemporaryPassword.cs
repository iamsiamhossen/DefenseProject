using System.Security.Cryptography;

namespace KYAUCPChapter.Infrastructure.Identity;

public static class TemporaryPassword
{
    public const string ClaimType = "must_change_password";

    public const int Length = 10;

    private const string Uppercase = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private const string Lowercase = "abcdefghijkmnpqrstuvwxyz";
    private const string Digits = "23456789";
    private const string All = Uppercase + Lowercase + Digits;

    public static string Generate()
    {
        var characters = new char[Length];
        characters[0] = Pick(Uppercase);
        characters[1] = Pick(Lowercase);
        characters[2] = Pick(Digits);
        for (var index = 3; index < Length; index++)
        {
            characters[index] = Pick(All);
        }

        RandomNumberGenerator.Shuffle(characters.AsSpan());
        return new string(characters);
    }

    private static char Pick(string alphabet) => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)];
}
