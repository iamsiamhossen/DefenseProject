using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.API.Tests;

public sealed class RequestTamperingTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Students_cannot_reach_organizer_records_by_id()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var submissionId = await SeedSubmissionAsync(seeded.ContestId, student.Id, Now.AddMinutes(-30));
        var organizerContest = $"/api/organizer/contests/{seeded.ContestId}";

        HttpResponseMessage[] responses =
        [
            await student.Client.GetAsync($"{organizerContest}/problems/{seeded.InternalId}"),
            await student.Client.GetAsync($"{organizerContest}/problems/{seeded.InternalId}/test-cases/1"),
            await DeleteAsync(student.Client, $"{organizerContest}/problems/{seeded.InternalId}/test-cases/1"),
            await student.Client.GetAsync($"{organizerContest}/submissions/{submissionId}"),
            await PostAsync(student.Client, $"{organizerContest}/submissions/{submissionId}/rejudge"),
            await PostAsync(student.Client, $"{organizerContest}/participants/{Guid.NewGuid()}/disqualify", new { reason = "x" }),
            await PostAsync(student.Client, $"{organizerContest}/clarifications/{Guid.NewGuid()}/answer", new { answer = "x", audience = "Everyone" }),
            await student.Client.GetAsync($"/api/organizer/students/{student.Id}"),
        ];

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode));
        student.Client.Dispose();
    }

    [Fact]
    public async Task Registration_ignores_role_and_approval_fields()
    {
        using var client = NewClient();
        var response = await PostAsync(client, "/api/auth/register", new
        {
            fullName = "Anika Rahman",
            studentId = "221-15-001",
            batch = "52",
            department = "CSE",
            password = ValidPassword,
            role = "Organizer",
            roles = new[] { "Organizer" },
            approvalStatus = "Approved",
            isApproved = true,
        });
        Assert.True(response.IsSuccessStatusCode);

        using var signedIn = NewClient();
        Assert.Equal(HttpStatusCode.OK, (await LoginAsync(signedIn, "221-15-001")).StatusCode);
        var me = await ReadJsonAsync(await signedIn.GetAsync("/api/auth/me"));

        Assert.Equal(["Student"], me.GetProperty("roles").EnumerateArray().Select(role => role.GetString()));
        Assert.Equal("Pending", me.GetProperty("approvalStatus").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await signedIn.GetAsync("/api/organizer/contests")).StatusCode);
    }

    [Fact]
    public async Task Submissions_ignore_verdict_score_and_penalty_fields()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var response = await PostAsync(student.Client, $"{Problems(seeded.ContestId)}/{seeded.InternalId}/submissions", new
        {
            language = "cpp17",
            sourceCode = "int main() { return 0; }",
            verdict = "Accepted",
            status = "Judged",
            score = 100,
            penalty = 0,
            rank = 1,
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Equal(("Pending", JsonValueKind.Null), (body.GetProperty("status").GetString(), body.GetProperty("verdict").ValueKind));
        await using var db = Fixture.Database.CreateContext();
        var stored = await db.Submissions.SingleAsync();
        Assert.Equal((SubmissionStatus.Pending, (Verdict?)null), (stored.Status, stored.Verdict));
        student.Client.Dispose();
    }

    [Fact]
    public async Task Contest_creation_ignores_status_fields()
    {
        using var organizer = await SignedInOrganizerAsync();
        var startsAt = Now.AddDays(2);

        var response = await PostAsync(organizer, "/api/organizer/contests", new
        {
            title = "Tampered Contest",
            mode = "Individual",
            registrationOpensAt = Now.AddDays(1),
            registrationClosesAt = startsAt,
            startsAt,
            durationMinutes = 120,
            status = "Published",
            phase = "Finalized",
            finalizedAt = Now,
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("Draft", (await ReadJsonAsync(response)).GetProperty("contest").GetProperty("phase").GetString());
    }
}
