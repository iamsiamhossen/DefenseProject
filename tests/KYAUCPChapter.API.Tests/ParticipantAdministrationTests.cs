using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Tests;

public sealed class ParticipantAdministrationTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    private static string Participants(Guid contestId) => $"/api/organizer/contests/{contestId}/participants";

    [Fact]
    public async Task Organizers_search_by_name_or_student_id_and_see_activity()
    {
        var organizer = await SignedInOrganizerAsync();
        var anika = await StudentAsync("221-15-001", "Anika Rahman");
        var bashir = await StudentAsync("221-15-002", "Bashir Ahmed");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [anika.Id, bashir.Id]);
        await SeedSubmissionAsync(seeded.ContestId, anika.Id, Now.AddMinutes(-40), s => s.Complete(Verdict.WrongAnswer, 10, 1024, Now));
        await SeedSubmissionAsync(seeded.ContestId, anika.Id, Now.AddMinutes(-30), s => s.Complete(Verdict.Accepted, 10, 1024, Now));

        var all = await ListAsync(organizer, seeded.ContestId);
        Assert.Equal(
            [("Anika Rahman", "221-15-001", "Active", 2, 1), ("Bashir Ahmed", "221-15-002", "Active", 0, 0)],
            [.. all.Select(p => (Text(p, "name"), Text(p, "studentId"), Text(p, "status"), p.GetProperty("submissionCount").GetInt32(), p.GetProperty("solvedCount").GetInt32()))]);
        Assert.DoesNotContain("@kyau.test", JsonSerializer.Serialize(all));

        Assert.Equal(["Bashir Ahmed"], await NamesAsync(organizer, seeded.ContestId, "bash"));
        Assert.Equal(["Anika Rahman"], await NamesAsync(organizer, seeded.ContestId, "15-001"));
        Assert.Equal(["Bashir Ahmed"], await NamesAsync(organizer, seeded.ContestId, " 15-002 "));
        Assert.Empty(await NamesAsync(organizer, seeded.ContestId, "221-16"));
    }

    [Fact]
    public async Task Team_rows_list_the_leader_first_and_match_on_any_member()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var seeded = await SeedContestAsync(Stage.BeforeStart, team: (leader.Id, [member.Id]));

        var team = Assert.Single(await ListAsync(organizer, seeded.ContestId));
        Assert.Equal(("Seeded Team", JsonValueKind.Null), (Text(team, "name"), team.GetProperty("studentId").ValueKind));
        Assert.Equal(
            [("Leader Student", "221-15-101", true), ("Member Student", "221-15-102", false)],
            [.. team.GetProperty("members").EnumerateArray().Select(m => (Text(m, "fullName"), Text(m, "studentId"), m.GetProperty("isLeader").GetBoolean()))]);
        Assert.Equal(["Seeded Team"], await NamesAsync(organizer, seeded.ContestId, "15-102"));
    }

    [Fact]
    public async Task Withdrawing_before_the_start_needs_a_reason_and_removes_access_until_reinstated()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.BeforeStart, individuals: [student.Id]);
        var registrationId = Assert.Single(await ListAsync(organizer, seeded.ContestId)).GetProperty("registrationId").GetGuid();
        var withdraw = $"{Participants(seeded.ContestId)}/{registrationId}/withdraw";

        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, withdraw, new { reason = " " })));
        Assert.Equal(["Reason"], await ErrorKeysAsync(await PostAsync(organizer, withdraw, new { reason = new string('x', 501) })));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, withdraw, new { reason = "Registered with a borrowed student ID" })).StatusCode);

        var row = Assert.Single(await ListAsync(organizer, seeded.ContestId));
        Assert.Equal(("Withdrawn", "Registered with a borrowed student ID", "Club Organizer"), (Text(row, "status"), Text(row, "statusReason"), Text(row, "statusChangedBy")));
        var mine = await ReadJsonAsync(await student.Client.GetAsync($"{Contest(seeded.ContestId)}/participation"));
        Assert.Equal(("Withdrawn", "Registered with a borrowed student ID"), (Text(mine, "status"), Text(mine, "statusReason")));
        Assert.Equal("The organizers withdrew this registration.", await DetailAsync(await DeleteAsync(student.Client, $"{Contest(seeded.ContestId)}/registration")));
        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync($"{Contest(seeded.ContestId)}/clarifications")).StatusCode);
        Assert.Equal(0, (await ReadJsonAsync(await student.Client.GetAsync("/api/contests"))).EnumerateArray().Single().GetProperty("participantCount").GetInt32());
        Assert.Equal("Only an active registration can be withdrawn.", await DetailAsync(await PostAsync(organizer, withdraw, new { reason = "Again" })));

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/reinstate", new { reason = "Student ID verified" })).StatusCode);
        Assert.Equal("Active", Text(await ReadJsonAsync(await student.Client.GetAsync($"{Contest(seeded.ContestId)}/participation")), "status"));
    }

    [Fact]
    public async Task A_withdrawn_team_cannot_be_changed_by_its_members()
    {
        var organizer = await SignedInOrganizerAsync();
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var seeded = await SeedContestAsync(Stage.BeforeStart, team: (leader.Id, []));
        var registrationId = Assert.Single(await ListAsync(organizer, seeded.ContestId)).GetProperty("registrationId").GetGuid();

        await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/withdraw", new { reason = "Team name breaks the code of conduct" });

        Assert.Equal("The organizers withdrew this registration.", await DetailAsync(await DeleteAsync(leader.Client, $"{Contest(seeded.ContestId)}/team")));
    }

    [Fact]
    public async Task Disqualified_participants_keep_read_access_and_drop_to_the_bottom_unranked()
    {
        var organizer = await SignedInOrganizerAsync();
        var cheater = await StudentAsync("221-15-001", "Cheater Student");
        var honest = await StudentAsync("221-15-002", "Honest Student");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [cheater.Id, honest.Id]);
        await SeedSubmissionAsync(seeded.ContestId, cheater.Id, Now.AddMinutes(-50), s => s.Complete(Verdict.Accepted, 10, 1024, Now));
        var registrationId = (await ListAsync(organizer, seeded.ContestId)).Single(p => Text(p, "name") == "Cheater Student").GetProperty("registrationId").GetGuid();

        Assert.Equal(
            "Registrations can only be withdrawn before the contest starts. Disqualify the participant instead.",
            await DetailAsync(await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/withdraw", new { reason = "Copying" })));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/disqualify", new { reason = "Copied a solution" })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await cheater.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.InternalId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await cheater.Client.GetAsync($"{Contest(seeded.ContestId)}/submissions")).StatusCode);
        Assert.Equal(
            "The organizers disqualified this registration, so it can no longer compete.",
            await DetailAsync(await PostAsync(cheater.Client, $"{Problems(seeded.ContestId)}/{seeded.InternalId}/submissions", new { language = "cpp17", sourceCode = "int main() {}" })));
        Assert.Equal(
            "The organizers disqualified this registration, so it can no longer compete.",
            await DetailAsync(await PostAsync(cheater.Client, $"{Contest(seeded.ContestId)}/clarifications", new { question = "Why?" })));

        var rows = (await ReadJsonAsync(await honest.Client.GetAsync($"{Contest(seeded.ContestId)}/scoreboard"))).GetProperty("rows").EnumerateArray().ToList();
        Assert.Equal(
            [("Honest Student", 1, false), ("Cheater Student", -1, true)],
            [.. rows.Select(r => (Text(r, "displayName"), r.GetProperty("rank").ValueKind == JsonValueKind.Null ? -1 : r.GetProperty("rank").GetInt32(), r.GetProperty("isDisqualified").GetBoolean()))]);
    }

    [Fact]
    public async Task Final_standings_and_the_leaderboard_leave_disqualified_participants_unranked()
    {
        var organizer = await SignedInOrganizerAsync();
        var cheater = await StudentAsync("221-15-001", "Cheater Student");
        var honest = await StudentAsync("221-15-002", "Honest Student");
        var seeded = await SeedContestAsync(Stage.Ended, individuals: [cheater.Id, honest.Id]);
        await SeedSubmissionAsync(seeded.ContestId, cheater.Id, Now.AddDays(-1).AddMinutes(20), s => s.Complete(Verdict.Accepted, 10, 1024, Now));
        var registrationId = (await ListAsync(organizer, seeded.ContestId)).Single(p => Text(p, "name") == "Cheater Student").GetProperty("registrationId").GetGuid();
        await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/disqualify", new { reason = "Copied a solution" });

        Assert.Equal(HttpStatusCode.OK, (await PostAsync(organizer, $"/api/organizer/contests/{seeded.ContestId}/finalize")).StatusCode);

        Assert.Equal(
            "A disqualification can only be lifted before the final standings are published.",
            await DetailAsync(await PostAsync(organizer, $"{Participants(seeded.ContestId)}/{registrationId}/reinstate", new { reason = "Appeal" })));
        var final = (await ReadJsonAsync(await honest.Client.GetAsync($"{Contest(seeded.ContestId)}/scoreboard"))).GetProperty("rows").EnumerateArray().ToList();
        Assert.Equal([("Honest Student", false), ("Cheater Student", true)], [.. final.Select(r => (Text(r, "displayName"), r.GetProperty("isDisqualified").GetBoolean()))]);
        var leaderboard = (await ReadJsonAsync(await NewClient().GetAsync("/api/leaderboard"))).GetProperty("rows").EnumerateArray().Select(r => Text(r, "name")).ToList();
        Assert.Equal(["Honest Student"], leaderboard);
        var history = Assert.Single((await ReadJsonAsync(await cheater.Client.GetAsync("/api/me/contest-history"))).EnumerateArray());
        Assert.Equal(("Disqualified", JsonValueKind.Null), (Text(history, "status"), history.GetProperty("result").GetProperty("rank").ValueKind));
    }

    [Fact]
    public async Task Administration_is_for_organizers_and_scoped_to_the_contest()
    {
        var organizer = await SignedInOrganizerAsync();
        var student = await StudentAsync("221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);
        var other = await SeedContestAsync(Stage.Running);
        var registrationId = Assert.Single(await ListAsync(organizer, seeded.ContestId)).GetProperty("registrationId").GetGuid();

        Assert.Equal(HttpStatusCode.Forbidden, (await student.Client.GetAsync(Participants(seeded.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student.Client, $"{Participants(seeded.ContestId)}/{registrationId}/disqualify", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Participants(other.ContestId)}/{registrationId}/disqualify", new { reason = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await organizer.GetAsync(Participants(Guid.NewGuid()))).StatusCode);
    }

    private static async Task<List<JsonElement>> ListAsync(HttpClient client, Guid contestId, string? search = null)
    {
        var response = await client.GetAsync(search is null ? Participants(contestId) : $"{Participants(contestId)}?search={Uri.EscapeDataString(search)}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return [.. (await ReadJsonAsync(response)).EnumerateArray()];
    }

    private static async Task<List<string?>> NamesAsync(HttpClient client, Guid contestId, string search) =>
        [.. (await ListAsync(client, contestId, search)).Select(p => Text(p, "name"))];

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();
}
