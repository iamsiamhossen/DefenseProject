using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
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
        Assert.Equal("A practice problem needs at least one hidden test case.", error.Message);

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
}
