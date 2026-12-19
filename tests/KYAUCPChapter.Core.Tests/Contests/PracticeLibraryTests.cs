using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Scoring;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Contests;

public class PracticeLibraryTests
{
    private static readonly DateTime CreatedAt = Now.AddDays(-30);

    [Fact]
    public void Library_is_finalized_and_open_for_practice()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);

        Assert.Equal(Contest.PracticeLibraryId, library.Id);
        Assert.True(library.IsPracticeLibrary);
        Assert.Equal(ContestPhase.Finalized, library.GetPhase(Now));
        Assert.True(library.IsOpenForPractice(Now));
        Assert.False(library.IsRegistrationOpen(Now));
        Assert.False(library.AcceptsSubmissions(Now));
    }

    [Fact]
    public void Organizers_add_edit_and_remove_problems_and_test_cases_at_any_time()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);

        var problem = AddJudgeableProblem(library, "P1");
        library.UpdateInternalProblem(problem.Id, "P1", "Renamed", "Statement", 2000, 262144, Now);
        library.AddTestCase(problem.Id, "5", "5", isSample: true, Now);
        library.AddTestCase(problem.Id, "7", "7", isSample: false, Now);
        library.RemoveTestCase(problem.Id, 1, Now);
        var second = AddJudgeableProblem(library, "P2");
        library.RemoveProblem(second.Id, Now);

        Assert.Equal("Renamed", Assert.Single(library.Problems).Title);
        Assert.Equal(2, problem.TestCases.Count);
    }

    [Fact]
    public void A_practice_problem_needs_a_hidden_test_case()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);

        var error = Assert.Throws<DomainException>(() =>
            library.AddInternalProblem("P1", "Only samples", "Statement", 1000, 262144, [new("1", "1", IsSample: true)], Now));
        Assert.Equal("A Gym problem needs at least one hidden test case.", error.Message);

        var problem = AddJudgeableProblem(library, "P1");
        Assert.Throws<DomainException>(() => library.RemoveTestCase(problem.Id, 1, Now));
    }

    [Fact]
    public void Library_holds_internal_problems_only()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);

        Assert.Throws<DomainException>(() => library.AddTophProblem("P1", "Remote", "abc", "https://toph.co/p/abc", Now));
    }

    [Fact]
    public void Library_details_and_schedule_cannot_be_changed_and_it_is_never_published()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);

        Assert.Throws<DomainException>(() => library.UpdateDetails("Other", null, Now));
        Assert.Throws<DomainException>(() => library.Publish(Now));
    }

    [Fact]
    public void Ordinary_finalized_contest_problems_stay_locked()
    {
        var contest = PublishedContest();

        Assert.Throws<DomainException>(() => AddJudgeableProblem(contest, "B", AfterContest));
    }

    [Fact]
    public void A_library_problem_is_copied_into_a_contest_with_everything_needed_to_judge_it()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);
        var checking = new OutputChecking(true, true, 1e-6, null);
        var source = library.AddInternalProblem("P1", "Even or Odd", "Print Even or Odd.", 2000, 131072,
            [new("7", "Odd", IsSample: true), new("4", "Even"), new("0", "Even")], Now, checking);
        var contest = DraftContest();

        var copy = contest.CopyLibraryProblem(source, "B", Now);

        Assert.NotEqual(source.Id, copy.Id);
        Assert.Equal(contest.Id, copy.ContestId);
        Assert.Equal(("B", "Even or Odd", "Print Even or Odd.", 2000, 131072, checking),
            (copy.Label, copy.Title, copy.Statement, copy.TimeLimitMs, copy.MemoryLimitKb, copy.OutputChecking));
        Assert.Equal(
            source.TestCases.Select(t => (t.Position, t.IsSample, t.Input, t.ExpectedOutput)),
            copy.TestCases.Select(t => (t.Position, t.IsSample, t.Input, t.ExpectedOutput)));
    }

    [Fact]
    public void A_copy_and_its_library_problem_change_independently()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);
        var source = AddJudgeableProblem(library, "P1");
        var contest = DraftContest();
        var copy = contest.CopyLibraryProblem(source, "A", Now);

        contest.UpdateInternalProblem(copy.Id, "A", "Contest version", "New statement", 3000, 262144, Now);
        contest.UpdateTestCase(copy.Id, 1, "10 20", "30", Now);
        library.UpdateInternalProblem(source.Id, "P1", "Library version", "Other statement", 1000, 262144, Now);
        library.AddTestCase(source.Id, "5 5", "10", isSample: false, Now);

        Assert.Equal(("Contest version", 1, "10 20"), (copy.Title, copy.TestCases.Count, copy.TestCases[0].Input));
        Assert.Equal(("Library version", 2, "1 2"), (source.Title, source.TestCases.Count, source.TestCases[0].Input));
    }

    [Fact]
    public void Only_library_problems_are_copied_and_only_into_editable_contests()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);
        var source = AddJudgeableProblem(library, "P1");
        var other = DraftContest();
        var contestProblem = AddJudgeableProblem(other, "A");

        Assert.Equal("Only Gym problems can be copied into a contest.",
            Assert.Throws<DomainException>(() => DraftContest().CopyLibraryProblem(contestProblem, "A", Now)).Message);
        Assert.Equal("This problem is already in the Gym.",
            Assert.Throws<DomainException>(() => library.CopyLibraryProblem(source, "P2", Now)).Message);
        Assert.Throws<DomainException>(() => other.CopyLibraryProblem(source, "A", Now));
        Assert.Throws<DomainException>(() => PublishedContest().CopyLibraryProblem(source, "B", DuringContest));
    }

    [Fact]
    public void Chosen_problems_of_a_finalized_contest_are_copied_into_the_library_with_tests_and_classification()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);
        AddJudgeableProblem(library, "P1");
        var contest = DraftContest();
        var b = contest.AddInternalProblem("B", "Second", "Statement B", 3000, 131072, [new("x", "y", IsSample: true), new("1", "2")], Now, new OutputChecking(true, false, null, 1e-9));
        var a = AddJudgeableProblem(contest, "A");
        AddJudgeableProblem(contest, "C");
        contest.Publish(Now);
        contest.ClassifyProblem(b.Id, ProblemDifficulty.Hard, [ProblemTag.Math]);
        ContestFinalizer.Finalize(contest, [], [], AfterContest);

        var copies = library.CopyFinalizedContestProblems(contest, [b.Id, a.Id, b.Id], AfterContest);

        Assert.Equal([("P2", "Problem A"), ("P3", "Second")], copies.Select(p => (p.Label, p.Title)));
        var copyOfB = copies[1];
        Assert.Equal((library.Id, "Statement B", 3000, 131072, b.OutputChecking, ProblemDifficulty.Hard),
            (copyOfB.ContestId, copyOfB.Statement, copyOfB.TimeLimitMs, copyOfB.MemoryLimitKb, copyOfB.OutputChecking, copyOfB.Difficulty));
        Assert.Equal([ProblemTag.Math], copyOfB.Tags);
        Assert.Equal(b.TestCases.Select(t => (t.Position, t.IsSample, t.Input, t.ExpectedOutput)), copyOfB.TestCases.Select(t => (t.Position, t.IsSample, t.Input, t.ExpectedOutput)));
        Assert.Equal(3, library.Problems.Count);
    }

    [Fact]
    public void Contest_problems_reach_the_library_only_after_the_final_standings_and_never_as_toph_references()
    {
        var library = Contest.CreatePracticeLibrary(CreatedAt);
        var contest = PublishedContest();
        var toph = contest.AddTophProblem("B", "Remote", "abc", "https://toph.co/p/abc", Now);
        var internalProblem = contest.Problems.Single(p => p.Label == "A");

        Assert.Equal("A contest's problems can be copied into the Gym once its final standings are published.",
            Assert.Throws<DomainException>(() => library.CopyFinalizedContestProblems(contest, [internalProblem.Id], AfterContest)).Message);

        ContestFinalizer.Finalize(contest, [], [], AfterContest);
        Assert.Equal("Toph problems can't be copied into the Gym.",
            Assert.Throws<DomainException>(() => library.CopyFinalizedContestProblems(contest, [internalProblem.Id, toph.Id], AfterContest)).Message);
        Assert.Equal("Choose at least one problem to copy.",
            Assert.Throws<DomainException>(() => library.CopyFinalizedContestProblems(contest, [], AfterContest)).Message);
        Assert.Equal("Contest problems can only be copied into the Gym.",
            Assert.Throws<DomainException>(() => DraftContest().CopyFinalizedContestProblems(contest, [internalProblem.Id], AfterContest)).Message);
        Assert.Empty(library.Problems);
    }
}
