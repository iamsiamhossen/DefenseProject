using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class SourceCodePrivacyTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Nobody_in_the_contest_sees_submission_source_code_while_it_runs()
    {
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, [member.Id]));
        var submissionId = await SeedSubmissionAsync(seeded.ContestId, leader.Id, Now.AddMinutes(-5), s => s.Complete(Verdict.Accepted, 10, 1024, Now.AddMinutes(-4)));

        foreach (var client in new[] { leader.Client, member.Client })
        {
            var response = await client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{submissionId}");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var body = await ReadJsonAsync(response);
            Assert.Equal(JsonValueKind.Null, body.GetProperty("sourceCode").ValueKind);
            Assert.Equal("Accepted", body.GetProperty("submission").GetProperty("verdict").GetString());
            Assert.DoesNotContain("int main", await response.Content.ReadAsStringAsync());
        }

        var listed = await (await leader.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions")).Content.ReadAsStringAsync();
        Assert.Contains(submissionId.ToString(), listed);
        Assert.DoesNotContain("int main", listed);
    }

    [Fact]
    public async Task Organizers_read_submission_source_code_while_the_contest_runs()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001", "Nusrat Jahan");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var other = await SeedContestAsync(Stage.Running);
        var submissionId = await SeedSubmissionAsync(seeded.ContestId, student.Id, Now.AddMinutes(-5), s => s.Complete(Verdict.WrongAnswer, 12, 2048, Now.AddMinutes(-4)));
        var url = $"/api/organizer/contests/{seeded.ContestId}/submissions/{submissionId}";

        var body = await ReadJsonAsync(await organizer.GetAsync(url));

        Assert.Equal("int main() {}", body.GetProperty("sourceCode").GetString());
        Assert.Equal("Nusrat Jahan", body.GetProperty("participant").GetString());
        Assert.Equal("WrongAnswer", body.GetProperty("submission").GetProperty("verdict").GetString());
        Assert.Equal(JsonValueKind.Null, (await ReadJsonAsync(await student.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{submissionId}"))).GetProperty("sourceCode").ValueKind);
        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync($"/api/organizer/contests/{other.ContestId}/submissions/{submissionId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync($"/api/organizer/contests/{seeded.ContestId}/submissions/{Guid.NewGuid()}")).StatusCode);
    }

    [Fact]
    public async Task A_new_submission_does_not_echo_its_source_code_while_the_contest_runs()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var response = await PostAsync(student.Client, $"{Problems(seeded.ContestId)}/{seeded.InternalId}/submissions", new { language = "cpp17", sourceCode = "int main() { return 0; }" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.DoesNotContain("int main", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Source_code_is_available_again_once_the_contest_is_no_longer_running()
    {
        var student = await StudentAsync("221-15-001");
        var other = await StudentAsync("221-15-002");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [student.Id, other.Id]);
        var submissionId = await SeedSubmissionAsync(seeded.ContestId, student.Id, Now.AddDays(-1).AddMinutes(30));

        var mine = await ReadJsonAsync(await student.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{submissionId}"));

        Assert.Equal("int main() {}", mine.GetProperty("sourceCode").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await other.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions/{submissionId}")).StatusCode);
    }
}
