using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.Core.Domain.Contests;

public sealed class Contest
{
    public const string PracticeLibraryTitle = "Practice library";

    public static readonly Guid PracticeLibraryId = Guid.Parse("0199d000-0000-7000-8000-00000000d001");

    private readonly List<Problem> _problems = [];

    private Contest(string title, string description, ContestMode mode)
    {
        Id = Guid.CreateVersion7();
        Title = title;
        Description = description;
        Mode = mode;
        Status = ContestStatus.Draft;
    }

    public Guid Id { get; private set; }

    public string Title { get; private set; }

    public string Description { get; private set; }

    public string Rules { get; private set; } = string.Empty;

    public ContestMode Mode { get; private set; }

    public ContestStatus Status { get; private set; }

    public ContestSchedule Schedule { get; private set; } = null!;

    public DateTime? FinalizedAt { get; private set; }

    public bool IsPracticeLibrary { get; private set; }

    public IReadOnlyList<Problem> Problems => _problems.AsReadOnly();

    public static Contest Create(string title, string? description, ContestMode mode, ContestSchedule schedule, DateTime now)
    {
        if (schedule.RegistrationOpensAt < now)
        {
            throw new DomainException("Contest timestamps cannot be set in the past.");
        }

        return new Contest(Guard.Required(title, "Contest title"), description?.Trim() ?? string.Empty, mode)
        {
            Schedule = schedule
        };
    }

    public static Contest CreatePracticeLibrary(DateTime createdAt) =>
        new(PracticeLibraryTitle, string.Empty, ContestMode.Individual)
        {
            Id = PracticeLibraryId,
            Schedule = new ContestSchedule(createdAt, createdAt, createdAt, 1, null),
            Status = ContestStatus.Finalized,
            FinalizedAt = createdAt,
            IsPracticeLibrary = true
        };

    public ContestPhase GetPhase(DateTime now) => Status switch
    {
        ContestStatus.Draft => ContestPhase.Draft,
        ContestStatus.Finalized => ContestPhase.Finalized,
        _ when now < Schedule.StartsAt => ContestPhase.Published,
        _ when now < Schedule.EndsAt => ContestPhase.Running,
        _ => ContestPhase.Ended
    };

    public bool IsRegistrationOpen(DateTime now) =>
        Status == ContestStatus.Published
        && Schedule.RegistrationOpensAt <= now
        && now < Schedule.RegistrationClosesAt;

    public bool AcceptsSubmissions(DateTime now) => GetPhase(now) == ContestPhase.Running;

    public bool IsOpenForPractice(DateTime now) => GetPhase(now) == ContestPhase.Finalized;

    public bool HidesSubmissionSourceCode(DateTime now) => GetPhase(now) == ContestPhase.Running;

    public bool AreProblemsVisibleToParticipants(DateTime now) =>
        GetPhase(now) is ContestPhase.Running or ContestPhase.Ended or ContestPhase.Finalized;

    public void UpdateDetails(string title, string? description, DateTime now)
    {
        EnsureEditable(now);
        Title = Guard.Required(title, "Contest title");
        Description = description?.Trim() ?? string.Empty;
    }

    public void SetRules(string? rules, DateTime now)
    {
        EnsureEditable(now);
        var trimmed = rules?.Trim() ?? string.Empty;
        if (trimmed.Length > FieldLengths.ContestRules)
        {
            throw new DomainException($"Additional rules can be at most {FieldLengths.ContestRules} characters.");
        }

        Rules = trimmed;
    }

    public void ChangeMode(ContestMode mode, bool hasRegistrations, DateTime now)
    {
        EnsureEditable(now);
        if (mode != Mode && hasRegistrations)
        {
            throw new DomainException("Contest mode cannot be changed after a registration exists.");
        }

        Mode = mode;
    }

    public void Reschedule(ContestSchedule schedule, DateTime now)
    {
        EnsureEditable(now);
        EnsureTimestampChange(Schedule.RegistrationOpensAt, schedule.RegistrationOpensAt, now, "Registration opening time");
        EnsureTimestampChange(Schedule.RegistrationClosesAt, schedule.RegistrationClosesAt, now, "Registration closing time");
        EnsureTimestampChange(Schedule.StartsAt, schedule.StartsAt, now, "Contest start time");
        EnsureTimestampChange(Schedule.FreezeAt, schedule.FreezeAt, now, "Freeze time");
        Schedule = schedule;
    }

    public void Publish(DateTime now)
    {
        if (Status != ContestStatus.Draft)
        {
            throw new DomainException("Only a draft contest can be published.");
        }

        if (Schedule.RegistrationOpensAt <= now)
        {
            throw new DomainException("Registration opening, registration closing and start times must be in the future to publish.");
        }

        if (_problems.Count == 0)
        {
            throw new DomainException("A contest needs at least one problem before it can be published.");
        }

        if (_problems.Any(p => p.Type == ProblemType.Internal && !p.HasHiddenTestCase))
        {
            throw new DomainException("Every internal problem needs at least one hidden test case before publication.");
        }

        Status = ContestStatus.Published;
    }

    public void Unpublish(DateTime now)
    {
        if (Status != ContestStatus.Published)
        {
            throw new DomainException("Only a published contest can be unpublished.");
        }

        if (Schedule.RegistrationOpensAt <= now)
        {
            throw new DomainException("A contest can be unpublished only before its registration opens.");
        }

        Status = ContestStatus.Draft;
    }

    public void EnsureCanBeDeleted()
    {
        if (Status != ContestStatus.Draft)
        {
            throw new DomainException("Only a draft contest can be deleted.");
        }
    }

    public Problem AddInternalProblem(
        string label,
        string title,
        string statement,
        int timeLimitMs,
        int memoryLimitKb,
        IReadOnlyCollection<TestCaseContent> testCases,
        DateTime now,
        OutputChecking? outputChecking = null)
    {
        EnsureProblemsEditable(now);
        if (RequiresHiddenTestCase && testCases.All(t => t.IsSample))
        {
            throw new DomainException(IsPracticeLibrary
                ? "A Gym problem needs at least one hidden test case."
                : "An internal problem added to a published contest needs at least one hidden test case.");
        }

        var problem = Problem.CreateInternal(Id, IsPracticeLibrary ? NextLibraryLabel() : UniqueLabel(label, null), title, statement, timeLimitMs, memoryLimitKb, outputChecking ?? OutputChecking.Default);
        foreach (var testCase in testCases)
        {
            problem.AddTestCase(testCase.Input, testCase.ExpectedOutput, testCase.IsSample);
        }

        _problems.Add(problem);
        return problem;
    }

    public Problem CopyLibraryProblem(Problem source, string label, DateTime now)
    {
        if (IsPracticeLibrary)
        {
            throw new DomainException("This problem is already in the Gym.");
        }

        if (source.ContestId != PracticeLibraryId || source.Type != ProblemType.Internal)
        {
            throw new DomainException("Only Gym problems can be copied into a contest.");
        }

        return AddCopy(source, label, now);
    }

    public IReadOnlyList<Problem> CopyFinalizedContestProblems(Contest source, IReadOnlyCollection<Guid> problemIds, DateTime now)
    {
        if (!IsPracticeLibrary)
        {
            throw new DomainException("Contest problems can only be copied into the Gym.");
        }

        if (source.IsPracticeLibrary || source.Status != ContestStatus.Finalized)
        {
            throw new DomainException("A contest's problems can be copied into the Gym once its final standings are published.");
        }

        if (problemIds.Count == 0)
        {
            throw new DomainException("Choose at least one problem to copy.");
        }

        var chosen = problemIds.Distinct().Select(source.GetProblem).OrderBy(p => p.Label, StringComparer.OrdinalIgnoreCase).ToList();
        if (chosen.Any(p => p.Type != ProblemType.Internal))
        {
            throw new DomainException("Toph problems can't be copied into the Gym.");
        }

        return [.. chosen.Select(problem =>
        {
            var copy = AddCopy(problem, string.Empty, now);
            copy.Classify(problem.Difficulty, problem.Tags);
            return copy;
        })];
    }

    private Problem AddCopy(Problem source, string label, DateTime now)
    {
        var testCases = source.TestCases
            .OrderBy(t => t.Position)
            .Select(t => new TestCaseContent(t.Input, t.ExpectedOutput, t.IsSample))
            .ToList();
        return AddInternalProblem(label, source.Title, source.Statement!, source.TimeLimitMs!.Value, source.MemoryLimitKb!.Value, testCases, now, source.OutputChecking);
    }

    public Problem AddTophProblem(string label, string title, string externalProblemId, string externalProblemUrl, DateTime now)
    {
        EnsureProblemsEditable(now);
        if (IsPracticeLibrary)
        {
            throw new DomainException("The Gym holds internal problems only.");
        }

        var problem = Problem.CreateToph(Id, UniqueLabel(label, null), title, externalProblemId, externalProblemUrl);
        _problems.Add(problem);
        return problem;
    }

    public void UpdateInternalProblem(Guid problemId, string label, string title, string statement, int timeLimitMs, int memoryLimitKb, DateTime now, OutputChecking? outputChecking = null)
    {
        EnsureProblemsEditable(now);
        var problem = GetProblem(problemId);
        problem.UpdateInternal(IsPracticeLibrary ? problem.Label : UniqueLabel(label, problemId), title, statement, timeLimitMs, memoryLimitKb, outputChecking ?? OutputChecking.Default);
    }

    public void UpdateTophProblem(Guid problemId, string label, string title, string externalProblemId, string externalProblemUrl, DateTime now)
    {
        EnsureProblemsEditable(now);
        GetProblem(problemId).UpdateToph(UniqueLabel(label, problemId), title, externalProblemId, externalProblemUrl);
    }

    public void RemoveProblem(Guid problemId, DateTime now)
    {
        EnsureProblemsEditable(now);
        var problem = GetProblem(problemId);
        if (Status == ContestStatus.Published && _problems.Count == 1)
        {
            throw new DomainException("A published contest must keep at least one problem.");
        }

        _problems.Remove(problem);
    }

    public TestCase AddTestCase(Guid problemId, string input, string expectedOutput, bool isSample, DateTime now)
    {
        EnsureProblemsEditable(now);
        return GetProblem(problemId).AddTestCase(input, expectedOutput, isSample);
    }

    public void UpdateTestCase(Guid problemId, int position, string input, string expectedOutput, DateTime now)
    {
        EnsureProblemsEditable(now);
        GetProblem(problemId).UpdateTestCase(position, input, expectedOutput);
    }

    public void RemoveTestCase(Guid problemId, int position, DateTime now)
    {
        EnsureProblemsEditable(now);
        GetProblem(problemId).RemoveTestCase(position, keepAHiddenTestCase: RequiresHiddenTestCase);
    }

    public void ClassifyProblem(Guid problemId, ProblemDifficulty? difficulty, IReadOnlyCollection<ProblemTag> tags) =>
        GetProblem(problemId).Classify(difficulty, tags);

    public bool HasProblem(Guid problemId) => _problems.Any(p => p.Id == problemId);

    internal void MarkFinalized(DateTime now)
    {
        Status = ContestStatus.Finalized;
        FinalizedAt = now;
    }

    private bool RequiresHiddenTestCase => Status == ContestStatus.Published || IsPracticeLibrary;

    private void EnsureProblemsEditable(DateTime now)
    {
        if (!IsPracticeLibrary)
        {
            EnsureEditable(now);
        }
    }

    private void EnsureEditable(DateTime now)
    {
        var phase = GetPhase(now);
        if (phase != ContestPhase.Draft && phase != ContestPhase.Published)
        {
            throw new DomainException("A contest cannot be edited after it starts.");
        }
    }

    private Problem GetProblem(Guid problemId) =>
        _problems.SingleOrDefault(p => p.Id == problemId)
        ?? throw new DomainException("Problem was not found in this contest.");

    private string NextLibraryLabel()
    {
        var used = _problems
            .Select(p => p.Label.StartsWith('P') && int.TryParse(p.Label[1..], out var number) ? number : 0)
            .DefaultIfEmpty(0)
            .Max();
        return $"P{used + 1}";
    }

    private string UniqueLabel(string label, Guid? problemId)
    {
        var trimmed = Guard.Required(label, "Problem label");
        if (_problems.Any(p => p.Id != problemId && string.Equals(p.Label, trimmed, StringComparison.OrdinalIgnoreCase)))
        {
            throw new DomainException($"Problem label '{trimmed}' is already used in this contest.");
        }

        return trimmed;
    }

    private static void EnsureTimestampChange(DateTime? current, DateTime? proposed, DateTime now, string name)
    {
        if (current == proposed)
        {
            return;
        }

        if (current <= now)
        {
            throw new DomainException($"{name} has already passed and cannot be changed.");
        }

        if (proposed < now)
        {
            throw new DomainException($"{name} cannot be set in the past.");
        }
    }
}
