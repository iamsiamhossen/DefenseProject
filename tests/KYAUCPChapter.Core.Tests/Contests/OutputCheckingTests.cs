using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Contests;

public class OutputCheckingTests
{
    private static readonly OutputChecking Default = OutputChecking.Default;
    private static readonly OutputChecking CaseSensitive = Default with { CaseSensitive = true };
    private static readonly OutputChecking SpaceSensitive = Default with { SpaceChangeSensitive = true };

    private static OutputChecking Tolerance(double? absolute = null, double? relative = null) =>
        Default with { FloatAbsoluteTolerance = absolute, FloatRelativeTolerance = relative };

    [Theory]
    [InlineData("1 2 3", "1 2 3")]
    [InlineData("1 2 3", "1\n2\n3")]
    [InlineData("1 2 3", "  1\t\t2   3  \n\n")]
    [InlineData("1 2\n3\n", "1 2 3")]
    [InlineData("YES\r\n", "YES\n")]
    [InlineData("a\vb\fc", "a b c")]
    [InlineData("", "")]
    [InlineData("", "\n  \n")]
    [InlineData("\n", "")]
    public void By_default_any_amount_of_whitespace_separates_tokens(string expected, string actual) =>
        Assert.True(Default.Accepts(expected, actual));

    [Theory]
    [InlineData("1 2 3", "1 2")]
    [InlineData("1 2", "1 2 3")]
    [InlineData("1 2", "12")]
    [InlineData("12", "1 2")]
    [InlineData("", "0")]
    [InlineData("0", "")]
    [InlineData("3", "3.0")]
    [InlineData("3.14", "3.140")]
    [InlineData("3", "+3")]
    public void Tokens_must_match_one_for_one(string expected, string actual) =>
        Assert.False(Default.Accepts(expected, actual));

    [Theory]
    [InlineData("YES", "yes")]
    [InlineData("Yes No", "yES nO")]
    [InlineData("Ünïcode", "ünïcode")]
    public void Letter_case_is_ignored_by_default(string expected, string actual)
    {
        Assert.True(Default.Accepts(expected, actual));
        Assert.False(CaseSensitive.Accepts(expected, actual));
    }

    [Fact]
    public void Case_sensitive_checking_still_ignores_whitespace_amounts() =>
        Assert.True(CaseSensitive.Accepts("YES\nNO", "YES   NO\n"));

    [Theory]
    [InlineData("1 2\n", "1 2\n")]
    [InlineData("1 2\r\n3\r\n", "1 2\n3\n")]
    [InlineData("", "")]
    [InlineData("  a\t b\n", "  a\t b\n")]
    public void Space_change_sensitive_checking_accepts_identical_whitespace(string expected, string actual) =>
        Assert.True(SpaceSensitive.Accepts(expected, actual));

    [Theory]
    [InlineData("1 2\n", "1  2\n")]
    [InlineData("1 2\n", "1\n2\n")]
    [InlineData("1 2\n", "1 2")]
    [InlineData("1 2", "1 2\n")]
    [InlineData("1 2\n", " 1 2\n")]
    [InlineData("1 2\n", "1\t2\n")]
    [InlineData("1 2\n", "1 2\n\n")]
    [InlineData("", "\n")]
    public void Space_change_sensitive_checking_rejects_any_change_in_whitespace(string expected, string actual)
    {
        Assert.False(SpaceSensitive.Accepts(expected, actual));
        Assert.True(Default.Accepts(expected, actual));
    }

    [Fact]
    public void Space_change_sensitive_checking_still_ignores_letter_case_unless_also_case_sensitive()
    {
        Assert.True(SpaceSensitive.Accepts("YES\n", "yes\n"));
        Assert.False((SpaceSensitive with { CaseSensitive = true }).Accepts("YES\n", "yes\n"));
    }

    [Theory]
    [InlineData("0.0314", "3.14000000e-2")]
    [InlineData("3.14000000e-2", "0.0314")]
    [InlineData("3", "3.0")]
    [InlineData("3", "3.")]
    [InlineData("0.5", ".5")]
    [InlineData("100", "1E2")]
    [InlineData("100", "1e+2")]
    [InlineData("-0.0", "0")]
    [InlineData("-2.5", "-2.5000001")]
    [InlineData("+7", "7")]
    public void With_a_tolerance_set_any_valid_float_format_is_accepted(string expected, string actual) =>
        Assert.True(Tolerance(absolute: 1e-6).Accepts(expected, actual));

    [Theory]
    [InlineData(1.0, 1.0009, true)]
    [InlineData(1.0, 1.00099, true)]
    [InlineData(1.0, 1.0011, false)]
    [InlineData(1.0, 0.99901, true)]
    [InlineData(1000000.0, 1000000.0009, true)]
    [InlineData(1000000.0, 1000000.01, false)]
    public void Absolute_tolerance_bounds_the_difference(double expected, double actual, bool accepted) =>
        Assert.Equal(accepted, Tolerance(absolute: 1e-3).Accepts(Number(expected), Number(actual)));

    [Theory]
    [InlineData(1000000.0, 1000999.0, true)]
    [InlineData(1000000.0, 1001000.0, true)]
    [InlineData(1000000.0, 1001001.0, false)]
    [InlineData(-1000.0, -1001.0, true)]
    [InlineData(-1000.0, -1001.1, false)]
    [InlineData(0.0, 0.0, true)]
    [InlineData(0.0, 1e-300, false)]
    public void Relative_tolerance_scales_with_the_expected_value(double expected, double actual, bool accepted) =>
        Assert.Equal(accepted, Tolerance(relative: 1e-3).Accepts(Number(expected), Number(actual)));

    [Theory]
    [InlineData("0.001", "0.0019", true)]
    [InlineData("1000", "1000.5", true)]
    [InlineData("1000", "1002", false)]
    [InlineData("0.001", "0.0025", false)]
    public void A_float_within_either_tolerance_is_accepted(string expected, string actual, bool accepted) =>
        Assert.Equal(accepted, Tolerance(absolute: 1e-3, relative: 1e-3).Accepts(expected, actual));

    [Theory]
    [InlineData("1.5", "1,5")]
    [InlineData("1.5", "abc")]
    [InlineData("1.5", "inf")]
    [InlineData("1.5", "nan")]
    [InlineData("1.5", "0x1.8p0")]
    [InlineData("1.5", "1.5.0")]
    [InlineData("1.5", "1e")]
    [InlineData("1.5", "e5")]
    [InlineData("1.5", ".")]
    [InlineData("1.5", "-")]
    [InlineData("1.5", "1e999")]
    [InlineData("1.5", "١.٥")]
    public void A_numeric_answer_needs_a_valid_finite_float(string expected, string actual) =>
        Assert.False(Tolerance(absolute: 100).Accepts(expected, actual));

    [Fact]
    public void Tokens_that_are_not_numbers_are_still_compared_as_text_when_a_tolerance_is_set()
    {
        var checking = Tolerance(absolute: 1e-6);

        Assert.True(checking.Accepts("Case #1: 0.5000", "case #1: 0.5"));
        Assert.False(checking.Accepts("Case #1: 0.5000", "Case #2: 0.5"));
        Assert.True(checking.Accepts("inf", "INF"));
        Assert.False((checking with { CaseSensitive = true }).Accepts("Impossible 1.0", "impossible 1.0"));
    }

    [Fact]
    public void A_zero_tolerance_compares_numbers_exactly_in_any_format()
    {
        var checking = Tolerance(absolute: 0);

        Assert.True(checking.Accepts("0.25", "2.5e-1"));
        Assert.False(checking.Accepts("0.25", "0.2500001"));
    }

    [Fact]
    public void Tolerance_applies_together_with_space_change_sensitivity()
    {
        var checking = SpaceSensitive with { FloatAbsoluteTolerance = 1e-6 };

        Assert.True(checking.Accepts("0.5 0.25\n", "5e-1 0.25000000\n"));
        Assert.False(checking.Accepts("0.5 0.25\n", "0.5  0.25\n"));
    }

    [Theory]
    [InlineData(-0.001, null)]
    [InlineData(null, -1.0)]
    [InlineData(double.NaN, null)]
    [InlineData(null, double.PositiveInfinity)]
    public void Tolerances_must_be_finite_and_not_negative(double? absolute, double? relative) =>
        Assert.Throws<DomainException>(() => Tolerance(absolute, relative).Validated());

    [Fact]
    public void Problems_store_their_checking_settings_and_start_with_the_spec_defaults()
    {
        var contest = DraftContest();
        var custom = new OutputChecking(true, true, 1e-6, 1e-4);

        var plain = contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [], Now);
        var checkedProblem = contest.AddInternalProblem("B", "Area", "Print the area.", 1000, 262144, [], Now, custom);
        contest.UpdateInternalProblem(plain.Id, "A", "Sum", "Print a + b.", 1000, 262144, Now, Default with { FloatRelativeTolerance = 1e-9 });

        Assert.Equal(Default with { FloatRelativeTolerance = 1e-9 }, plain.OutputChecking);
        Assert.Equal(custom, checkedProblem.OutputChecking);
        Assert.Throws<DomainException>(() => contest.AddInternalProblem("C", "Bad", "S", 1000, 262144, [], Now, Tolerance(absolute: -1)));
        Assert.Equal(2, contest.Problems.Count);
    }

    private static string Number(double value) => value.ToString("R", System.Globalization.CultureInfo.InvariantCulture);
}
