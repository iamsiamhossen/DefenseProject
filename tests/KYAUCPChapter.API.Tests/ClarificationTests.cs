using System.Net;
using System.Text.Json;

namespace KYAUCPChapter.API.Tests;

public sealed class ClarificationTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private static string Clarifications(Guid contestId) => $"{Contest(contestId)}/clarifications";

    private static string Organizer(Guid contestId) => $"/api/organizer/contests/{contestId}";

    [Fact]
    public async Task A_private_answer_reaches_only_the_asker_and_a_public_one_reaches_everyone_without_the_askers_name()
    {
        var organizer = await SignedInOrganizerAsync();
        var asker = await StudentAsync("221-15-001", "Asker Student");
        var other = await StudentAsync("221-15-002", "Other Student");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [asker.Id, other.Id]);

        var asked = await PostAsync(asker.Client, Clarifications(seeded.ContestId), new { problemId = seeded.InternalId, question = "Can n be zero?" });
        Assert.Equal(HttpStatusCode.Created, asked.StatusCode);
        var question = await ReadJsonAsync(asked);
        var id = question.GetProperty("id").GetGuid();
        Assert.Equal(("Open", "A", true, "Asker Student"), (Text(question, "status"), Text(question, "problemLabel"), question.GetProperty("isMine").GetBoolean(), Text(question, "askedBy")));
        Assert.Empty(await ListAsync(other.Client, seeded.ContestId));

        var queue = await ReadJsonAsync(await organizer.GetAsync($"{Organizer(seeded.ContestId)}/clarifications"));
        Assert.Equal(
            [(id, "Open", "Asker Student", "Asker Student")],
            [.. queue.EnumerateArray().Select(c => (c.GetProperty("clarification").GetProperty("id").GetGuid(), Text(c.GetProperty("clarification"), "status"), Text(c, "participant"), Text(c.GetProperty("clarification"), "askedBy")))]);

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, Answer(seeded.ContestId, id), new { answer = "No, n is at least 1.", audience = "Asker" })).StatusCode);
        var mine = Assert.Single(await ListAsync(asker.Client, seeded.ContestId));
        Assert.Equal(("Answered", "No, n is at least 1.", "Asker"), (Text(mine, "status"), Text(mine, "answer"), Text(mine, "audience")));
        Assert.Empty(await ListAsync(other.Client, seeded.ContestId));
        Assert.Equal("This question has already been answered.", await DetailAsync(await PostAsync(organizer, Answer(seeded.ContestId, id), new { answer = "Again", audience = "AllParticipants" })));

        var second = await ReadJsonAsync(await PostAsync(other.Client, Clarifications(seeded.ContestId), new { question = "Is the time limit per test?" }));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, Answer(seeded.ContestId, second.GetProperty("id").GetGuid()), new { answer = "Yes.", audience = "AllParticipants" })).StatusCode);
        var seenByAsker = (await ListAsync(asker.Client, seeded.ContestId)).Single(c => c.GetProperty("id").GetGuid() == second.GetProperty("id").GetGuid());
        Assert.Equal(("Is the time limit per test?", "Yes.", false, JsonValueKind.Null), (Text(seenByAsker, "question"), Text(seenByAsker, "answer"), seenByAsker.GetProperty("isMine").GetBoolean(), seenByAsker.GetProperty("askedBy").ValueKind));
    }

    [Fact]
    public async Task Team_members_share_their_teams_questions()
    {
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, [member.Id]));

        Assert.Equal(HttpStatusCode.Created, (await PostAsync(member.Client, Clarifications(seeded.ContestId), new { question = "Is output case-sensitive?" })).StatusCode);

        var seenByLeader = Assert.Single(await ListAsync(leader.Client, seeded.ContestId));
        Assert.Equal((true, "Member Student"), (seenByLeader.GetProperty("isMine").GetBoolean(), Text(seenByLeader, "askedBy")));
    }

    [Fact]
    public async Task Questions_are_validated_and_only_accepted_while_running()
    {
        var students = new List<(HttpClient Client, Guid Id)>();
        for (var i = 1; i <= 5; i++)
        {
            students.Add(await StudentAsync($"221-15-00{i}"));
        }

        var student = students[0];
        var running = await SeedContestAsync(Stage.Running, individuals: [.. students.Select(s => s.Id)]);
        var ended = await SeedContestAsync(Stage.Ended, individuals: [students[3].Id]);
        var other = await SeedContestAsync(Stage.Running);

        Assert.Equal(["Question"], await ErrorKeysAsync(await PostAsync(students[0].Client, Clarifications(running.ContestId), new { question = " " })));
        Assert.Equal(["Question"], await ErrorKeysAsync(await PostAsync(students[1].Client, Clarifications(running.ContestId), new { question = new string('x', 2001) })));
        Assert.Equal("Choose a problem from this contest.", await DetailAsync(await PostAsync(students[2].Client, Clarifications(running.ContestId), new { problemId = running.TophId, question = "About Toph?" })));
        Assert.Equal("Questions can only be sent while the contest is running.", await DetailAsync(await PostAsync(students[3].Client, Clarifications(ended.ContestId), new { question = "Late question" })));
        Assert.Equal(
            "Only registered participants can use this contest's clarifications.",
            await ForbiddenDetailAsync(await PostAsync(students[4].Client, Clarifications(other.ContestId), new { question = "Not registered" })));
        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync(Clarifications(other.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.Client.GetAsync(Clarifications(Guid.NewGuid()))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await SignedInOrganizerAsync()).GetAsync(Clarifications(running.ContestId))).StatusCode);
    }

    [Fact]
    public async Task Questions_are_limited_to_one_every_30_seconds_per_student()
    {
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var first = await PostAsync(student.Client, Clarifications(seeded.ContestId), new { question = "First" });
        var second = await PostAsync(student.Client, Clarifications(seeded.ContestId), new { question = "Second" });

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.Equal("You can send a question once every 30 seconds. Wait a moment and try again.", Text(await ReadJsonAsync(second), "detail"));
        Assert.InRange(int.Parse(second.Headers.GetValues("Retry-After").Single()), 1, 30);
    }

    [Fact]
    public async Task Organizers_dismiss_questions_and_post_announcements_that_every_participant_sees()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var upcoming = await SeedContestAsync(Stage.BeforeStart, individuals: [student.Id]);
        var running = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var draft = await SeedContestAsync(Stage.Draft);

        var announced = await PostAsync(organizer, $"{Organizer(upcoming.ContestId)}/announcements", new { text = "The contest starts 10 minutes late." });
        Assert.Equal(HttpStatusCode.Created, announced.StatusCode);
        var announcement = Assert.Single(await ListAsync(student.Client, upcoming.ContestId));
        Assert.Equal((true, "The contest starts 10 minutes late.", "AllParticipants"), (announcement.GetProperty("isAnnouncement").GetBoolean(), Text(announcement, "answer"), Text(announcement, "audience")));
        Assert.Equal(["Text"], await ErrorKeysAsync(await PostAsync(organizer, $"{Organizer(upcoming.ContestId)}/announcements", new { text = "" })));
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Organizer(draft.ContestId)}/announcements", new { text = "Hello" })).StatusCode);

        var asked = await ReadJsonAsync(await PostAsync(student.Client, Clarifications(running.ContestId), new { question = "Please share hidden tests" }));
        var id = asked.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Organizer(upcoming.ContestId)}/clarifications/{id}/dismiss")).StatusCode);
        Assert.Equal(["Audience"], await ErrorKeysAsync(await PostAsync(organizer, Answer(running.ContestId, id), new { answer = "No." })));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"{Organizer(running.ContestId)}/clarifications/{id}/dismiss")).StatusCode);
        var dismissed = Assert.Single(await ListAsync(student.Client, running.ContestId));
        Assert.Equal(("Dismissed", JsonValueKind.Null), (Text(dismissed, "status"), dismissed.GetProperty("answer").ValueKind));
        Assert.Equal("This question has already been closed.", await DetailAsync(await PostAsync(organizer, $"{Organizer(running.ContestId)}/clarifications/{id}/dismiss")));
        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync($"{Organizer(running.ContestId)}/clarifications")).StatusCode);
    }

    private static string Answer(Guid contestId, Guid clarificationId) => $"{Organizer(contestId)}/clarifications/{clarificationId}/answer";

    private static async Task<JsonElement[]> ListAsync(HttpClient client, Guid contestId)
    {
        var response = await client.GetAsync(Clarifications(contestId));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return [.. (await ReadJsonAsync(response)).EnumerateArray()];
    }

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
