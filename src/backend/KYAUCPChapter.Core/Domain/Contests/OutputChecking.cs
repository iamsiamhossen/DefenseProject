using System.Globalization;
using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.Core.Domain.Contests;

public sealed record OutputChecking(bool CaseSensitive, bool SpaceChangeSensitive, double? FloatAbsoluteTolerance, double? FloatRelativeTolerance)
{
    public static readonly OutputChecking Default = new(false, false, null, null);

    private bool HasFloatTolerance => FloatAbsoluteTolerance is not null || FloatRelativeTolerance is not null;

    public OutputChecking Validated()
    {
        EnsureTolerance(FloatAbsoluteTolerance, "Absolute float tolerance");
        EnsureTolerance(FloatRelativeTolerance, "Relative float tolerance");
        return this;
    }

    public bool Accepts(string expected, string actual)
    {
        var expectedParts = Split(Normalize(expected));
        var actualParts = Split(Normalize(actual));
        if (!SpaceChangeSensitive)
        {
            expectedParts = [.. expectedParts.Where(part => !IsWhitespace(part[0]))];
            actualParts = [.. actualParts.Where(part => !IsWhitespace(part[0]))];
        }

        if (expectedParts.Count != actualParts.Count)
        {
            return false;
        }

        for (var index = 0; index < expectedParts.Count; index++)
        {
            var (expectedPart, actualPart) = (expectedParts[index], actualParts[index]);
            var matches = IsWhitespace(expectedPart[0]) || IsWhitespace(actualPart[0])
                ? string.Equals(expectedPart, actualPart, StringComparison.Ordinal)
                : TokenMatches(expectedPart, actualPart);
            if (!matches)
            {
                return false;
            }
        }

        return true;
    }

    private bool TokenMatches(string expected, string actual)
    {
        if (HasFloatTolerance && TryParseFloat(expected, out var expectedValue))
        {
            if (!TryParseFloat(actual, out var actualValue))
            {
                return false;
            }

            var difference = Math.Abs(actualValue - expectedValue);
            return difference <= FloatAbsoluteTolerance || difference <= FloatRelativeTolerance * Math.Abs(expectedValue);
        }

        return string.Equals(expected, actual, CaseSensitive ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase);
    }

    private static bool TryParseFloat(string token, out double value)
    {
        value = 0;
        var index = token.Length > 0 && token[0] is '+' or '-' ? 1 : 0;
        var integerDigits = CountDigits(token, ref index);
        var fractionDigits = 0;
        if (index < token.Length && token[index] == '.')
        {
            index++;
            fractionDigits = CountDigits(token, ref index);
        }

        if (integerDigits + fractionDigits == 0)
        {
            return false;
        }

        if (index < token.Length && token[index] is 'e' or 'E')
        {
            index++;
            if (index < token.Length && token[index] is '+' or '-')
            {
                index++;
            }

            if (CountDigits(token, ref index) == 0)
            {
                return false;
            }
        }

        return index == token.Length
            && double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out value)
            && double.IsFinite(value);
    }

    private static int CountDigits(string token, ref int index)
    {
        var start = index;
        while (index < token.Length && char.IsAsciiDigit(token[index]))
        {
            index++;
        }

        return index - start;
    }

    private static string Normalize(string text) => text.Replace("\r\n", "\n", StringComparison.Ordinal);

    private static List<string> Split(string text)
    {
        var parts = new List<string>();
        var start = 0;
        for (var index = 1; index <= text.Length; index++)
        {
            if (index == text.Length || IsWhitespace(text[index]) != IsWhitespace(text[start]))
            {
                parts.Add(text[start..index]);
                start = index;
            }
        }

        return parts;
    }

    private static bool IsWhitespace(char character) => character is ' ' or '\t' or '\n' or '\v' or '\f' or '\r';

    private static void EnsureTolerance(double? tolerance, string name)
    {
        if (tolerance is { } value && (!double.IsFinite(value) || value < 0))
        {
            throw new DomainException($"{name} must be zero or a positive number.");
        }
    }
}
