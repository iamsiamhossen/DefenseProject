using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.Core.Domain.Contests;

public sealed class Problem
{
    public const int MinimumTimeLimitMs = 1_000;
    public const int MaximumTimeLimitMs = 15_000;
    public const int MinimumMemoryLimitKb = 16 * 1024;
    public const int MaximumMemoryLimitKb = 512 * 1024;

    private readonly List<TestCase> _testCases = [];

    private Problem(Guid contestId, ProblemType type)
    {
        Id = Guid.CreateVersion7();
        ContestId = contestId;
        Type = type;
    }

    public Guid Id { get; private set; }

    public Guid ContestId { get; private set; }

    public ProblemType Type { get; private set; }

    public string Label { get; private set; } = string.Empty;

    public string Title { get; private set; } = string.Empty;

    public string? Statement { get; private set; }

    public int? TimeLimitMs { get; private set; }

    public int? MemoryLimitKb { get; private set; }

    public string? ExternalProblemId { get; private set; }

    public string? ExternalProblemUrl { get; private set; }

    public bool CaseSensitive { get; private set; }

    public bool SpaceChangeSensitive { get; private set; }

    public double? FloatAbsoluteTolerance { get; private set; }

    public double? FloatRelativeTolerance { get; private set; }

    public OutputChecking OutputChecking => new(CaseSensitive, SpaceChangeSensitive, FloatAbsoluteTolerance, FloatRelativeTolerance);

    public ProblemDifficulty? Difficulty { get; private set; }

    public IReadOnlyList<ProblemTag> Tags { get; private set; } = [];

    public IReadOnlyList<TestCase> TestCases => _testCases.AsReadOnly();

    internal static Problem CreateInternal(
        Guid contestId,
        string label,
        string title,
        string statement,
        int timeLimitMs,
        int memoryLimitKb,
        OutputChecking outputChecking)
    {
        var problem = new Problem(contestId, ProblemType.Internal);
        problem.UpdateInternal(label, title, statement, timeLimitMs, memoryLimitKb, outputChecking);
        return problem;
    }

    internal static Problem CreateToph(
        Guid contestId,
        string label,
        string title,
        string externalProblemId,
        string externalProblemUrl)
    {
        var problem = new Problem(contestId, ProblemType.Toph);
        problem.UpdateToph(label, title, externalProblemId, externalProblemUrl);
        return problem;
    }

    internal void UpdateInternal(string label, string title, string statement, int timeLimitMs, int memoryLimitKb, OutputChecking outputChecking)
    {
        EnsureType(ProblemType.Internal);
        var checking = outputChecking.Validated();
        Label = label;
        Title = Guard.Required(title, "Problem title");
        Statement = Guard.Required(statement, "Problem statement");
        TimeLimitMs = InRange(timeLimitMs, MinimumTimeLimitMs, MaximumTimeLimitMs, "Time limit", "ms");
        MemoryLimitKb = InRange(memoryLimitKb, MinimumMemoryLimitKb, MaximumMemoryLimitKb, "Memory limit", "KB");
        CaseSensitive = checking.CaseSensitive;
        SpaceChangeSensitive = checking.SpaceChangeSensitive;
        FloatAbsoluteTolerance = checking.FloatAbsoluteTolerance;
        FloatRelativeTolerance = checking.FloatRelativeTolerance;
    }

    internal void Classify(ProblemDifficulty? difficulty, IReadOnlyCollection<ProblemTag> tags)
    {
        EnsureType(ProblemType.Internal);
        if (difficulty is { } level && !Enum.IsDefined(level))
        {
            throw new DomainException("Choose Easy, Medium or Hard.");
        }

        if (tags.Any(tag => !Enum.IsDefined(tag)))
        {
            throw new DomainException("Choose tags from the list.");
        }

        Difficulty = difficulty;
        Tags = [.. tags.Distinct().Order()];
    }

    private static int InRange(int value, int minimum, int maximum, string name, string unit)
    {
        if (value < minimum || value > maximum)
        {
            throw new DomainException($"{name} must be between {minimum:N0} and {maximum:N0} {unit}.");
        }

        return value;
    }

    internal void UpdateToph(string label, string title, string externalProblemId, string externalProblemUrl)
    {
        EnsureType(ProblemType.Toph);
        var url = Guard.Required(externalProblemUrl, "Toph problem URL");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            throw new DomainException("Toph problem URL must be an absolute HTTP or HTTPS URL.");
        }

        Label = label;
        Title = Guard.Required(title, "Problem title");
        ExternalProblemId = Guard.Required(externalProblemId, "Toph problem ID");
        ExternalProblemUrl = url;
    }

    public const int MaxSampleTestCases = 3;

    public bool HasHiddenTestCase => _testCases.Any(t => !t.IsSample);

    internal TestCase AddTestCase(string input, string expectedOutput, bool isSample)
    {
        EnsureType(ProblemType.Internal);
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(expectedOutput);
        if (isSample && _testCases.Count(t => t.IsSample) >= MaxSampleTestCases)
        {
            throw new DomainException($"A problem can have at most {MaxSampleTestCases} open test cases.");
        }

        var position = _testCases.Count == 0 ? 1 : _testCases.Max(t => t.Position) + 1;
        var testCase = new TestCase(Id, position, isSample, input, expectedOutput);
        _testCases.Add(testCase);
        return testCase;
    }

    internal void UpdateTestCase(int position, string input, string expectedOutput)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(expectedOutput);
        GetTestCase(position).Update(input, expectedOutput);
    }

    internal void RemoveTestCase(int position, bool keepAHiddenTestCase)
    {
        var testCase = GetTestCase(position);
        if (keepAHiddenTestCase && !testCase.IsSample && _testCases.Count(t => !t.IsSample) == 1)
        {
            throw new DomainException("An internal problem in a published contest must keep at least one hidden test case.");
        }

        _testCases.Remove(testCase);
    }

    private TestCase GetTestCase(int position) =>
        _testCases.SingleOrDefault(t => t.Position == position)
        ?? throw new DomainException("Test case was not found.");

    private void EnsureType(ProblemType type)
    {
        if (Type != type)
        {
            throw new DomainException($"This operation is only available for {type} problems.");
        }
    }
}
