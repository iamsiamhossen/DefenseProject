using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class SubmissionTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private const string Source = "#include <cstdio>\nint main() { long long a, b; scanf(\"%lld %lld\", &a, &b); printf(\"%lld\", a + b); }";

    [Fact]
    public async Task Registered_student_submits_and_the_submission_waits_for_judging()
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var before = DateTime.UtcNow;

        var response = await SubmitAsync(student.Client, seeded.ContestId, seeded.InternalId);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await ReadJsonAsync(response);
        var id = body.GetProperty("id").GetGuid();
        Assert.Equal($"/api/contests/{seeded.ContestId}/submissions/{id}", response.Headers.Location?.AbsolutePath);
        Assert.Equal(
            ("A", "Sum", "cpp17", "C++17 (GCC)", "Anika Rahman", "Pending", JsonValueKind.Null),
            (Text(body, "problemLabel"), Text(body, "problemTitle"), Text(body, "language"), Text(body, "languageName"), Text(body, "submittedBy"), Text(body, "status"), body.GetProperty("verdict").ValueKind));
        Assert.DoesNotContain("sourceCode", body.GetRawText());

        await using var db = Fixture.Database.CreateContext();
        var stored = await db.Submissions.SingleAsync();
        Assert.Equal((student.Id, seeded.InternalId, SubmissionStatus.Pending, Source), (stored.SubmittedByUserId, stored.ProblemId, stored.Status, stored.SourceCode));
        Assert.InRange(stored.ReceivedAt, before.AddSeconds(-1), DateTime.UtcNow.AddSeconds(1));

        var detail = await ReadJsonAsync(await student.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{id}"));
        Assert.Equal(Source, Text(detail, "sourceCode"));
        Assert.Equal(id, detail.GetProperty("submission").GetProperty("id").GetGuid());
        student.Client.Dispose();
    }

    [Fact]
    public async Task Team_members_share_one_history_that_records_who_submitted()
    {
        var leader = await StudentAsync("leader@kyau.test", "221-15-101", "Leader Student");
        var member = await StudentAsync("member@kyau.test", "221-15-102", "Member Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, [member.Id]));

        Assert.Equal(HttpStatusCode.Created, (await SubmitAsync(leader.Client, seeded.ContestId, seeded.InternalId, "cpp17")).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await SubmitAsync(member.Client, seeded.ContestId, seeded.InternalId, "python3", "print(sum(map(int, input().split())))")).StatusCode);

        foreach (var client in new[] { leader.Client, member.Client })
        {
            var history = await ReadJsonAsync(await client.GetAsync($"{Contest(seeded.ContestId)}/submissions"));
            Assert.Equal(
                [("Member Student", "Python 3"), ("Leader Student", "C++17 (GCC)")],
                [.. history.EnumerateArray().Select(s => (Text(s, "submittedBy"), Text(s, "languageName")))]);
        }

        await using var db = Fixture.Database.CreateContext();
        Assert.Single((await db.Submissions.Select(s => s.RegistrationId).ToListAsync()).Distinct());
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task History_can_be_narrowed_to_one_problem_and_never_shows_other_participants_code()
    {
        var first = await StudentAsync("first@kyau.test", "221-15-001");
        var second = await StudentAsync("second@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [first.Id, second.Id]);
        var created = await ReadJsonAsync(await SubmitAsync(first.Client, seeded.ContestId, seeded.InternalId));
        var id = created.GetProperty("id").GetGuid();

        Assert.Single((await ReadJsonAsync(await first.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions?problemId={seeded.InternalId}"))).EnumerateArray());
        Assert.Empty((await ReadJsonAsync(await first.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions?problemId={seeded.TophId}"))).EnumerateArray());
        Assert.Empty((await ReadJsonAsync(await second.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions"))).EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await second.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{id}")).StatusCode);
        first.Client.Dispose();
        second.Client.Dispose();
    }

    [Fact]
    public async Task Only_registered_students_can_submit_or_read_submissions()
    {
        var registered = await StudentAsync("registered@kyau.test", "221-15-001");
        var outsider = await StudentAsync("outsider@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [registered.Id]);
        using var organizer = await SignedInOrganizerAsync();
        using var anonymous = NewClient();

        Assert.Equal("Only registered participants can open this contest's problems.", await ForbiddenDetailAsync(await SubmitAsync(outsider.Client, seeded.ContestId, seeded.InternalId)));
        Assert.Equal("Only registered participants can open this contest's problems.", await ForbiddenDetailAsync(await outsider.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions")));
        Assert.Equal(HttpStatusCode.Forbidden, (await SubmitAsync(organizer, seeded.ContestId, seeded.InternalId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await organizer.GetAsync($"{Contest(seeded.ContestId)}/submissions")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"{Contest(seeded.ContestId)}/submissions")).StatusCode);

        await using var db = Fixture.Database.CreateContext();
        Assert.False(await db.Submissions.AnyAsync());
        registered.Client.Dispose();
        outsider.Client.Dispose();
    }

    [Fact]
    public async Task Submissions_are_only_accepted_while_the_contest_is_running()
    {
        var early = await StudentAsync("early@kyau.test", "221-15-001");
        var late = await StudentAsync("late@kyau.test", "221-15-002");
        var beforeStart = await SeedContestAsync(Stage.BeforeStart, individuals: [early.Id]);
        var ended = await SeedContestAsync(Stage.Ended, individuals: [late.Id]);

        Assert.Equal("Problems open when the contest starts.", await ForbiddenDetailAsync(await SubmitAsync(early.Client, beforeStart.ContestId, beforeStart.InternalId)));
        Assert.Equal("Submissions are only accepted while the contest is running.", await DetailAsync(await SubmitAsync(late.Client, ended.ContestId, ended.InternalId)));
        Assert.Equal(HttpStatusCode.OK, (await late.Client.GetAsync($"{Contest(ended.ContestId)}/submissions")).StatusCode);
        early.Client.Dispose();
        late.Client.Dispose();
    }

    [Fact]
    public async Task Toph_problems_and_problems_of_other_contests_cannot_be_submitted()
    {
        var first = await StudentAsync("first@kyau.test", "221-15-001");
        var second = await StudentAsync("second@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [first.Id, second.Id]);
        var other = await SeedContestAsync(Stage.Running);

        Assert.Equal(HttpStatusCode.NotFound, (await SubmitAsync(first.Client, seeded.ContestId, seeded.TophId)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SubmitAsync(second.Client, seeded.ContestId, other.InternalId)).StatusCode);
        first.Client.Dispose();
        second.Client.Dispose();
    }

    [Theory]
    [InlineData(null, Source, "Language")]
    [InlineData("C++17", Source, "Language")]
    [InlineData("cpp17", null, "SourceCode")]
    [InlineData("cpp17", "   ", "SourceCode")]
    public async Task Requests_are_validated(string? language, string? sourceCode, string field)
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        Assert.Equal([field], await ErrorKeysAsync(await PostAsync(student.Client, $"{Problems(seeded.ContestId)}/{seeded.InternalId}/submissions", new { language, sourceCode })));
        student.Client.Dispose();
    }

    [Fact]
    public async Task Source_code_is_limited_to_64_KB()
    {
        var atLimit = await StudentAsync("at@kyau.test", "221-15-001");
        var overLimit = await StudentAsync("over@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [atLimit.Id, overLimit.Id]);

        Assert.Equal(HttpStatusCode.Created, (await SubmitAsync(atLimit.Client, seeded.ContestId, seeded.InternalId, sourceCode: new string('a', Submission.MaxSourceCodeBytes - 2) + "é")).StatusCode);
        var rejected = await SubmitAsync(overLimit.Client, seeded.ContestId, seeded.InternalId, sourceCode: new string('a', Submission.MaxSourceCodeBytes - 1) + "é");
        Assert.Equal(["SourceCode"], await ErrorKeysAsync(rejected));
        atLimit.Client.Dispose();
        overLimit.Client.Dispose();
    }

    [Fact]
    public async Task A_student_can_submit_once_every_10_seconds()
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var teammate = await StudentAsync("teammate@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, team: (student.Id, [teammate.Id]));

        var first = await SubmitAsync(student.Client, seeded.ContestId, seeded.InternalId);
        var second = await SubmitAsync(student.Client, seeded.ContestId, seeded.InternalId);
        var teammateSubmission = await SubmitAsync(teammate.Client, seeded.ContestId, seeded.InternalId);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.Equal("application/problem+json", second.Content.Headers.ContentType?.MediaType);
        Assert.Equal("You can submit once every 10 seconds. Wait a moment and try again.", Text(await ReadJsonAsync(second), "detail"));
        Assert.InRange(int.Parse(second.Headers.GetValues("Retry-After").Single()), 1, 10);
        Assert.Equal(HttpStatusCode.Created, teammateSubmission.StatusCode);
        student.Client.Dispose();
        teammate.Client.Dispose();
    }

    [Fact]
    public async Task Students_get_the_supported_languages()
    {
        using var student = await SignedInStudentAsync();
        using var anonymous = NewClient();

        var languages = await ReadJsonAsync(await student.GetAsync("/api/submission-languages"));

        Assert.Equal(
            [("c", "C (GCC)"), ("cpp17", "C++17 (GCC)"), ("java", "Java"), ("python3", "Python 3")],
            [.. languages.EnumerateArray().Select(l => (Text(l, "id"), Text(l, "name")))]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/submission-languages")).StatusCode);
    }

    private static Task<HttpResponseMessage> SubmitAsync(HttpClient client, Guid contestId, Guid problemId, string language = "cpp17", string sourceCode = Source) =>
        PostAsync(client, $"{Problems(contestId)}/{problemId}/submissions", new { language, sourceCode });

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
