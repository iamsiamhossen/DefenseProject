using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Contests;

public class ProblemClassificationTests
{
    [Fact]
    public void Classification_sets_difficulty_and_sorted_distinct_tags_even_after_the_contest_ends()
    {
        var contest = PublishedContest();
        var problem = contest.Problems.Single();

        contest.ClassifyProblem(problem.Id, ProblemDifficulty.Easy, [ProblemTag.Math, ProblemTag.Implementation, ProblemTag.Math]);

        Assert.Equal(ProblemDifficulty.Easy, problem.Difficulty);
        Assert.Equal([ProblemTag.Math, ProblemTag.Implementation], problem.Tags);
    }

    [Fact]
    public void Classification_can_be_cleared()
    {
        var contest = PublishedContest();
        var problem = contest.Problems.Single();
        contest.ClassifyProblem(problem.Id, ProblemDifficulty.Hard, [ProblemTag.Graphs]);

        contest.ClassifyProblem(problem.Id, null, []);

        Assert.Null(problem.Difficulty);
        Assert.Empty(problem.Tags);
    }

    [Fact]
    public void Unknown_values_and_toph_problems_are_rejected()
    {
        var contest = DraftContest();
        var problem = AddJudgeableProblem(contest, "A");
        var toph = contest.AddTophProblem("B", "Remote", "abc", "https://toph.co/p/abc", Now);

        Assert.Throws<DomainException>(() => contest.ClassifyProblem(problem.Id, (ProblemDifficulty)7, []));
        Assert.Throws<DomainException>(() => contest.ClassifyProblem(problem.Id, null, [(ProblemTag)99]));
        Assert.Throws<DomainException>(() => contest.ClassifyProblem(toph.Id, ProblemDifficulty.Easy, []));
    }

    [Fact]
    public void Library_problems_get_the_next_free_label_and_keep_it_on_edit()
    {
        var library = Contest.CreatePracticeLibrary(Now.AddDays(-1));

        var first = library.AddInternalProblem("ignored", "One", "S", 1000, 262144, OneTestCase, Now);
        var second = library.AddInternalProblem("A", "Two", "S", 1000, 262144, OneTestCase, Now);
        library.RemoveProblem(first.Id, Now);
        var third = library.AddInternalProblem("A", "Three", "S", 1000, 262144, OneTestCase, Now);
        library.UpdateInternalProblem(third.Id, "Z", "Three again", "S", 1000, 262144, Now);

        Assert.Equal(("P2", "P3"), (second.Label, third.Label));
    }
}
