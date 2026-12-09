using System.Net;
using System.Text.Json;
using Library = KYAUCPChapter.Core.Domain.Contests.Contest;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class PracticeLibraryTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Practice = "/api/practice/problems";

    [Fact]
    public async Task Lists_internal_problems_of_finalized_contests_with_the_students_own_progress()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");

        var finalized = await SeedContestAsync(Stage.Ended, individuals: [anika.Id, bashir.Id]);
        var startsAt = Now.AddDays(-1);
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(5), s => s.Complete(Verdict.WrongAnswer, 5, 1024, startsAt.AddMinutes(6)));
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(9), s => s.Complete(Verdict.Accepted, 5, 1024, startsAt.AddMinutes(10)));
        await SeedSubmissionAsync(finalized.ContestId, bashir.Id, startsAt.AddMinutes(7), s => s.Complete(Verdict.WrongAnswer, 5, 1024, startsAt.AddMinutes(8)));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);
        await SeedContestAsync(Stage.Ended, individuals: [anika.Id]);
        await SeedContestAsync(Stage.Running);

        var forAnika = (await ReadJsonAsync(await anika.Client.GetAsync(Practice))).EnumerateArray().ToList();
        var problem = Assert.Single(forAnika);
        Assert.Equal(
            (finalized.InternalId.ToString(), finalized.ContestId.ToString(), "Access Contest", "A", "Sum", 2000, 262144, true, 2),
            (problem.GetProperty("id").GetString(), problem.GetProperty("contestId").GetString(), problem.GetProperty("contestTitle").GetString(),
                problem.GetProperty("label").GetString(), problem.GetProperty("title").GetString(), problem.GetProperty("timeLimitMs").GetInt32(),
                problem.GetProperty("memoryLimitKb").GetInt32(), problem.GetProperty("solved").GetBoolean(), problem.GetProperty("attempts").GetInt32()));

        var forBashir = Assert.Single((await ReadJsonAsync(await bashir.Client.GetAsync(Practice))).EnumerateArray());
        Assert.Equal((false, 1), (forBashir.GetProperty("solved").GetBoolean(), forBashir.GetProperty("attempts").GetInt32()));

        using var visitor = NewClient();
        var forVisitor = Assert.Single((await ReadJsonAsync(await visitor.GetAsync(Practice))).EnumerateArray());
        Assert.Equal((JsonValueKind.Null, JsonValueKind.Null), (forVisitor.GetProperty("solved").ValueKind, forVisitor.GetProperty("attempts").ValueKind));
        var forOrganizer = Assert.Single((await ReadJsonAsync(await organizer.GetAsync(Practice))).EnumerateArray());
        Assert.Equal(JsonValueKind.Null, forOrganizer.GetProperty("solved").ValueKind);
    }

    [Fact]
    public async Task The_library_is_empty_until_a_contest_is_finalized()
    {
        await SeedContestAsync(Stage.Ended);
        using var visitor = NewClient();

        Assert.Empty((await ReadJsonAsync(await visitor.GetAsync(Practice))).EnumerateArray());
    }
    [Fact]
    public async Task Organizers_add_practice_problems_that_students_solve_and_that_stay_out_of_contest_lists()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001", "Anika Rahman");
        var finalized = await SeedContestAsync(Stage.Ended);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);

        var created = await PostAsync(organizer, $"/api/organizer/contests/{Library.PracticeLibraryId}/problems/internal", new
        {
            label = "P1",
            title = "Even or Odd",
            statement = "Print Even or Odd.",
            timeLimitMs = 1000,
            memoryLimitKb = 262144,
            testCases = new[] { new { input = "7", expectedOutput = "Odd", isSample = true }, new { input = "4", expectedOutput = "Even", isSample = false } }
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var problemId = (await ReadJsonAsync(created)).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(organizer, $"/api/organizer/contests/{Library.PracticeLibraryId}/problems/{problemId}/test-cases",
            new { input = "0", expectedOutput = "Even", isSample = false })).StatusCode);

        var listed = (await ReadJsonAsync(await student.Client.GetAsync(Practice))).EnumerateArray().ToList();
        Assert.Equal(
            new (Guid, string?)[] { (problemId, "Practice library"), (finalized.InternalId, "Access Contest") },
            listed.Select(p => (p.GetProperty("id").GetGuid(), p.GetProperty("contestTitle").GetString())));

        var library = (await ReadJsonAsync(await student.Client.GetAsync(Contest(Library.PracticeLibraryId)))).GetProperty("isPracticeLibrary");
        Assert.True(library.GetBoolean());
        var submitted = await PostAsync(student.Client, $"{Problems(Library.PracticeLibraryId)}/{problemId}/submissions", new { language = "cpp17", sourceCode = "int main() {}" });
        Assert.Equal(HttpStatusCode.Created, submitted.StatusCode);
        Assert.True((await ReadJsonAsync(submitted)).GetProperty("isPractice").GetBoolean());

        using var visitor = NewClient();
        var publicIds = (await ReadJsonAsync(await visitor.GetAsync("/api/contests"))).EnumerateArray().Select(c => c.GetProperty("id").GetGuid());
        var organizerIds = (await ReadJsonAsync(await organizer.GetAsync("/api/organizer/contests"))).EnumerateArray().Select(c => c.GetProperty("id").GetGuid());
        Assert.DoesNotContain(Library.PracticeLibraryId, publicIds);
        Assert.DoesNotContain(Library.PracticeLibraryId, organizerIds);

        var delete = await DeleteAsync(organizer, $"/api/organizer/contests/{Library.PracticeLibraryId}/problems/{problemId}");
        Assert.Equal(HttpStatusCode.BadRequest, delete.StatusCode);
        Assert.Equal("Students have submitted solutions to this problem, so it can't be deleted.", await DetailAsync(delete));
    }

    [Fact]
    public async Task Practice_problems_need_a_hidden_test_case_and_cannot_be_toph_references()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var problems = $"/api/organizer/contests/{Library.PracticeLibraryId}/problems";

        var samplesOnly = await PostAsync(organizer, $"{problems}/internal", new
        {
            label = "P1", title = "Samples only", statement = "S", timeLimitMs = 1000, memoryLimitKb = 262144,
            testCases = new[] { new { input = "1", expectedOutput = "1", isSample = true } }
        });
        Assert.Equal("A practice problem needs at least one hidden test case.", await DetailAsync(samplesOnly));

        var toph = await PostAsync(organizer, $"{problems}/toph", new { label = "P2", title = "Remote", externalProblemId = "abc", externalProblemUrl = "https://toph.co/p/abc" });
        Assert.Equal("The practice library holds internal problems only.", await DetailAsync(toph));
    }

    [Fact]
    public async Task Organizers_classify_any_internal_problem_and_practice_shows_difficulty_tags_and_acceptance()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var finalized = await SeedContestAsync(Stage.Ended, individuals: [anika.Id]);
        var startsAt = Now.AddDays(-1);
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(5), s => s.Complete(Verdict.WrongAnswer, 5, 1024, startsAt.AddMinutes(6)));
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(7), s => s.Complete(Verdict.WrongAnswer, 5, 1024, startsAt.AddMinutes(8)));
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(9), s => s.Complete(Verdict.Accepted, 5, 1024, startsAt.AddMinutes(10)));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);
        await using (var db = Fixture.Database.CreateContext())
        {
            var contest = await db.Contests.Include(c => c.Problems).SingleAsync(c => c.Id == finalized.ContestId);
            var failed = Submission.CreatePractice(contest, contest.Problems.Single(p => p.Id == finalized.InternalId), anika.Id, "cpp17", "int main() {}", Now);
            failed.StartProcessing();
            failed.Fail("Judge0 returned an internal error.");
            db.Submissions.Add(failed);
            await db.SaveChangesAsync();
        }

        var classification = $"/api/organizer/contests/{finalized.ContestId}/problems/{finalized.InternalId}/classification";
        var classified = await SendJsonAsync(organizer, HttpMethod.Put, classification, new { difficulty = "Easy", tags = new[] { "Math", "Implementation", "Math" } });
        Assert.Equal(HttpStatusCode.OK, classified.StatusCode);
        var detail = await ReadJsonAsync(classified);
        Assert.Equal("Easy", detail.GetProperty("difficulty").GetString());
        Assert.Equal(["Math", "Implementation"], detail.GetProperty("tags").EnumerateArray().Select(t => t.GetString()));

        Assert.Equal(HttpStatusCode.BadRequest, (await SendJsonAsync(organizer, HttpMethod.Put, classification, new { difficulty = "Impossible", tags = Array.Empty<string>() })).StatusCode);
        var toph = await SendJsonAsync(organizer, HttpMethod.Put, $"/api/organizer/contests/{finalized.ContestId}/problems/{finalized.TophId}/classification", new { difficulty = "Easy", tags = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.BadRequest, toph.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendJsonAsync(anika.Client, HttpMethod.Put, classification, new { difficulty = "Hard", tags = Array.Empty<string>() })).StatusCode);

        using var visitor = NewClient();
        var listed = Assert.Single((await ReadJsonAsync(await visitor.GetAsync(Practice))).EnumerateArray());
        Assert.Equal(
            ("Easy", 1, 3),
            (listed.GetProperty("difficulty").GetString(), listed.GetProperty("acceptedSubmissions").GetInt32(), listed.GetProperty("judgedSubmissions").GetInt32()));
        Assert.Equal(["Math", "Implementation"], listed.GetProperty("tags").EnumerateArray().Select(t => t.GetString()));
    }

    [Fact]
    public async Task Library_problems_are_labelled_automatically()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var problems = $"/api/organizer/contests/{Library.PracticeLibraryId}/problems/internal";
        object Body(string title) => new
        {
            label = "X",
            title,
            statement = "S",
            timeLimitMs = 1000,
            memoryLimitKb = 262144,
            testCases = new[] { new { input = "1", expectedOutput = "1", isSample = false } }
        };

        var first = await ReadJsonAsync(await PostAsync(organizer, problems, Body("One")));
        var second = await ReadJsonAsync(await PostAsync(organizer, problems, Body("Two")));

        Assert.Equal(("P1", "P2"), (first.GetProperty("label").GetString(), second.GetProperty("label").GetString()));
    }

    [Fact]
    public async Task The_library_has_no_scoreboard_and_is_not_counted_as_a_contest()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001", "Anika Rahman");
        var finalized = await SeedContestAsync(Stage.Ended);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);

        using var visitor = NewClient();
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync($"/api/contests/{Library.PracticeLibraryId}/scoreboard")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.Client.GetAsync($"/api/contests/{Library.PracticeLibraryId}/scoreboard")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync($"/api/organizer/contests/{Library.PracticeLibraryId}/scoreboard")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync($"/api/contests/{finalized.ContestId}/scoreboard")).StatusCode);

        var counts = (await ReadJsonAsync(await organizer.GetAsync("/api/organizer/me"))).GetProperty("activity").GetProperty("contests");
        Assert.Equal(1, counts.GetProperty("finalized").GetInt32());
        student.Client.Dispose();
    }

    private async Task SeedLibraryAsync()
    {
        await using var db = Fixture.Database.CreateContext();
        db.Contests.Add(Library.CreatePracticeLibrary(Now.AddDays(-30)));
        await db.SaveChangesAsync();
    }
}
