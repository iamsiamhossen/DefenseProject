namespace KYAUCPChapter.Core.Common;

public static class StudentNumbers
{
    public static bool AreDigitsOnly(string value) => value.Length > 0 && value.All(char.IsAsciiDigit);
}
