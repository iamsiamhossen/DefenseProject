using System.Net;
using System.Text.Json;
using Library = KYAUCPChapter.Core.Domain.Contests.Contest;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class PracticeLibraryTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Practice = "/api/practice/problems";

    private static string CopyToGym(Guid contestId) => $"/api/organizer/contests/{contestId}/problems/copy-to-gym";

    private async Task SeedGymSubmissionAsync(Guid problemId, Guid studentId, Verdict? verdict)
    {
        await using var db = Fixture.Database.CreateContext();
        var library = await db.Contests.Include(c => c.Problems).SingleAsync(c => c.Id == Library.PracticeLibraryId);
        var submission = Submission.CreatePractice(library, library.Problems.Single(p => p.Id == problemId), studentId, "cpp17", "int main() {}", Now);
        submission.StartProcessing();
        if (verdict is { } judged)
        {
            submission.Complete(judged, 5, 1024, Now);
        }
        else
        {
            submission.Fail("Judge0 returned an internal error.");
        }

        db.Submissions.Add(submission);
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Finalized_contest_problems_reach_the_gym_only_when_an_organizer_copies_them()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001", "Anika Rahman");
        var bashir = await StudentAsync("022115002", "Bashir Ahmed");
        var finalized = await SeedContestAsync(Stage.Ended, individuals: [anika.Id]);
        var startsAt = Now.AddDays(-1);
        await SeedSubmissionAsync(finalized.ContestId, anika.Id, startsAt.AddMinutes(9), s => s.Complete(Verdict.Accepted, 5, 1024, startsAt.AddMinutes(10)));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendJsonAsync(organizer, HttpMethod.Put, $"/api/organizer/contests/{finalized.ContestId}/problems/{finalized.InternalId}/classification",
            new { difficulty = "Medium", tags = new[] { "Math" } })).StatusCode);

        Assert.Empty((await ReadJsonAsync(await anika.Client.GetAsync(Practice))).EnumerateArray());

        var copied = await PostAsync(organizer, CopyToGym(finalized.ContestId), new { problemIds = new[] { finalized.InternalId } });

        Assert.Equal(HttpStatusCode.OK, copied.StatusCode);
        var copy = Assert.Single((await ReadJsonAsync(copied)).EnumerateArray());
        var copyId = copy.GetProperty("id").GetGuid();
        Assert.NotEqual(finalized.InternalId, copyId);
        Assert.Equal(("P1", "Sum"), (copy.GetProperty("label").GetString(), copy.GetProperty("title").GetString()));

        await SeedGymSubmissionAsync(copyId, bashir.Id, Verdict.WrongAnswer);
        await SeedGymSubmissionAsync(copyId, bashir.Id, Verdict.Accepted);
        await SeedGymSubmissionAsync(copyId, bashir.Id, null);
        var forAnika = Assert.Single((await ReadJsonAsync(await anika.Client.GetAsync(Practice))).EnumerateArray());
        Assert.Equal(
            (copyId, Library.PracticeLibraryId, "P1", "Sum", 2000, 262144, "Medium", 1, 2, false, 0),
            (forAnika.GetProperty("id").GetGuid(), forAnika.GetProperty("contestId").GetGuid(), forAnika.GetProperty("label").GetString(),
                forAnika.GetProperty("title").GetString(), forAnika.GetProperty("timeLimitMs").GetInt32(), forAnika.GetProperty("memoryLimitKb").GetInt32(),
                forAnika.GetProperty("difficulty").GetString(), forAnika.GetProperty("acceptedSubmissions").GetInt32(), forAnika.GetProperty("judgedSubmissions").GetInt32(),
                forAnika.GetProperty("solved").GetBoolean(), forAnika.GetProperty("attempts").GetInt32()));
        Assert.Equal(["Math"], forAnika.GetProperty("tags").EnumerateArray().Select(t => t.GetString()));
        var forBashir = Assert.Single((await ReadJsonAsync(await bashir.Client.GetAsync(Practice))).EnumerateArray());
        Assert.Equal((true, 3), (forBashir.GetProperty("solved").GetBoolean(), forBashir.GetProperty("attempts").GetInt32()));
        using var visitor = NewClient();
        var forVisitor = Assert.Single((await ReadJsonAsync(await visitor.GetAsync(Practice))).EnumerateArray());
        Assert.Equal(JsonValueKind.Null, forVisitor.GetProperty("solved").ValueKind);

        var source = await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{finalized.ContestId}/problems/{finalized.InternalId}"));
        var gymCopy = await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{Library.PracticeLibraryId}/problems/{copyId}"));
        Assert.Equal(source.GetProperty("statement").GetString(), gymCopy.GetProperty("statement").GetString());
        Assert.Equal(source.GetProperty("outputChecking").ToString(), gymCopy.GetProperty("outputChecking").ToString());
        Assert.Equal(source.GetProperty("testCases").ToString(), gymCopy.GetProperty("testCases").ToString());

        var again = await ReadJsonAsync(await PostAsync(organizer, CopyToGym(finalized.ContestId), new { problemIds = new[] { finalized.InternalId } }));
        Assert.Equal("P2", Assert.Single(again.EnumerateArray()).GetProperty("label").GetString());
    }

    [Fact]
    public async Task Only_internal_problems_of_finalized_contests_are_copied_into_the_gym()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("022115001", "Anika Rahman");
        var ended = await SeedContestAsync(Stage.Ended);
        var finalized = await SeedContestAsync(Stage.Ended);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);

        Assert.Equal("A contest's problems can be copied into the Gym once its final standings are published.",
            await DetailAsync(await PostAsync(organizer, CopyToGym(ended.ContestId), new { problemIds = new[] { ended.InternalId } })));
        Assert.Equal("Toph problems can't be copied into the Gym.",
            await DetailAsync(await PostAsync(organizer, CopyToGym(finalized.ContestId), new { problemIds = new[] { finalized.InternalId, finalized.TophId } })));
        Assert.Equal("Choose at least one problem to copy.",
            await DetailAsync(await PostAsync(organizer, CopyToGym(finalized.ContestId), new { problemIds = Array.Empty<Guid>() })));
        Assert.Equal("Problem was not found in this contest.",
            await DetailAsync(await PostAsync(organizer, CopyToGym(finalized.ContestId), new { problemIds = new[] { ended.InternalId } })));
        Assert.Equal("A contest's problems can be copied into the Gym once its final standings are published.",
            await DetailAsync(await PostAsync(organizer, CopyToGym(Library.PracticeLibraryId), new { problemIds = new[] { Guid.NewGuid() } })));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, CopyToGym(Guid.NewGuid()), new { problemIds = new[] { finalized.InternalId } })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, CopyToGym(finalized.ContestId), new { problemIds = new[] { finalized.InternalId } })).StatusCode);

        using var visitor = NewClient();
        Assert.Empty((await ReadJsonAsync(await visitor.GetAsync(Practice))).EnumerateArray());
    }
    [Fact]
    public async Task Organizers_add_practice_problems_that_students_solve_and_that_stay_out_of_contest_lists()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("022115001", "Anika Rahman");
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
            new (Guid, string?)[] { (problemId, "Practice library") },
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
        Assert.Equal("A Gym problem needs at least one hidden test case.", await DetailAsync(samplesOnly));

        var toph = await PostAsync(organizer, $"{problems}/toph", new { label = "P2", title = "Remote", externalProblemId = "abc", externalProblemUrl = "https://toph.co/p/abc" });
        Assert.Equal("The Gym holds internal problems only.", await DetailAsync(toph));
    }

    [Fact]
    public async Task Organizers_classify_any_internal_problem()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("022115001", "Anika Rahman");
        var finalized = await SeedContestAsync(Stage.Ended, individuals: [anika.Id]);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{finalized.ContestId}/finalize")).StatusCode);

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
        var student = await StudentAsync("022115001", "Anika Rahman");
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

    [Fact]
    public async Task Organizers_copy_a_gym_problem_into_a_contest_as_an_independent_problem()
    {
        await SeedLibraryAsync();
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("022115001", "Anika Rahman");
        var draft = await SeedContestAsync(Stage.Draft);
        var gymProblems = $"/api/organizer/contests/{Library.PracticeLibraryId}/problems";
        var created = await PostAsync(organizer, $"{gymProblems}/internal", new
        {
            label = "P1",
            title = "Even or Odd",
            statement = "Print Even or Odd.",
            timeLimitMs = 2000,
            memoryLimitKb = 131072,
            outputChecking = new { caseSensitive = true, spaceChangeSensitive = false, floatAbsoluteTolerance = (double?)null, floatRelativeTolerance = (double?)null },
            testCases = new[] { new { input = "7", expectedOutput = "Odd", isSample = true }, new { input = "4", expectedOutput = "Even", isSample = false } }
        });
        var gymId = (await ReadJsonAsync(created)).GetProperty("id").GetGuid();
        var contestProblems = $"/api/organizer/contests/{draft.ContestId}/problems";

        var copied = await PostAsync(organizer, $"{contestProblems}/from-gym", new { gymProblemId = gymId, label = "C" });

        Assert.Equal(HttpStatusCode.Created, copied.StatusCode);
        var copy = await ReadJsonAsync(copied);
        var copyId = copy.GetProperty("id").GetGuid();
        Assert.NotEqual(gymId, copyId);
        Assert.Equal(("C", "Even or Odd", "Print Even or Odd.", 2000, 131072, true),
            (copy.GetProperty("label").GetString(), copy.GetProperty("title").GetString(), copy.GetProperty("statement").GetString(),
                copy.GetProperty("timeLimitMs").GetInt32(), copy.GetProperty("memoryLimitKb").GetInt32(),
                copy.GetProperty("outputChecking").GetProperty("caseSensitive").GetBoolean()));
        Assert.Equal([true, false], copy.GetProperty("testCases").EnumerateArray().Select(t => t.GetProperty("isSample").GetBoolean()));
        var hidden = await ReadJsonAsync(await organizer.GetAsync($"{contestProblems}/{copyId}/test-cases/2"));
        Assert.Equal(("4", "Even"), (hidden.GetProperty("input").GetString(), hidden.GetProperty("expectedOutput").GetString()));

        Assert.Equal(HttpStatusCode.OK, (await SendJsonAsync(organizer, HttpMethod.Put, $"{contestProblems}/{copyId}/test-cases/2", new { input = "8", expectedOutput = "Even" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendJsonAsync(organizer, HttpMethod.Put, $"{gymProblems}/{gymId}/internal",
            new { label = "P1", title = "Even or Odd (updated)", statement = "Changed.", timeLimitMs = 1000, memoryLimitKb = 262144 })).StatusCode);
        var gymHidden = await ReadJsonAsync(await organizer.GetAsync($"{gymProblems}/{gymId}/test-cases/2"));
        var copyAfter = await ReadJsonAsync(await organizer.GetAsync($"{contestProblems}/{copyId}"));
        Assert.Equal("4", gymHidden.GetProperty("input").GetString());
        Assert.Equal(("Even or Odd", 2000), (copyAfter.GetProperty("title").GetString(), copyAfter.GetProperty("timeLimitMs").GetInt32()));

        var duplicateLabel = await PostAsync(organizer, $"{contestProblems}/from-gym", new { gymProblemId = gymId, label = "C" });
        Assert.Equal("Problem label 'C' is already used in this contest.", await DetailAsync(duplicateLabel));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{contestProblems}/from-gym", new { gymProblemId = draft.InternalId, label = "D" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"/api/organizer/contests/{Guid.NewGuid()}/problems/from-gym", new { gymProblemId = gymId, label = "D" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(organizer, $"{contestProblems}/from-gym", new { label = "D" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, $"{contestProblems}/from-gym", new { gymProblemId = gymId, label = "D" })).StatusCode);
    }
}
