using System.Net;
using System.Text.Json;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Teams;

namespace KYAUCPChapter.API.Tests;

public sealed class ParticipationTests(ApiFixture fixture) : ApiTest(fixture)
{
    private static readonly DateTime Now = DateTime.UtcNow.AddTicks(-(DateTime.UtcNow.Ticks % TimeSpan.TicksPerMinute));

    [Fact]
    public async Task Student_registers_individually_and_withdraws()
    {
        var contestId = await SeedContestAsync(ContestMode.Individual);
        using var student = await SignedInStudentAsync();

        Assert.Equal("None", await KindAsync(student, contestId));
        var registered = await PostAsync(student, $"{Base(contestId)}/registration");
        var again = await PostAsync(student, $"{Base(contestId)}/registration");
        var withdrawn = await DeleteAsync(student, $"{Base(contestId)}/registration");
        var withdrawnAgain = await DeleteAsync(student, $"{Base(contestId)}/registration");

        var body = await ReadJsonAsync(registered);
        Assert.Equal(("Individual", JsonValueKind.Null), (body.GetProperty("kind").GetString(), body.GetProperty("team").ValueKind));
        Assert.NotEqual(JsonValueKind.Null, body.GetProperty("registeredAt").ValueKind);
        Assert.Equal("The student already participates in this contest.", await DetailAsync(again));
        Assert.Equal("None", (await ReadJsonAsync(withdrawn)).GetProperty("kind").GetString());
        Assert.Equal("You aren't registered individually for this contest.", await DetailAsync(withdrawnAgain));
    }

    [Fact]
    public async Task Only_students_manage_their_participation()
    {
        var contestId = await SeedContestAsync(ContestMode.Individual);
        using var organizer = await SignedInOrganizerAsync();
        using var anonymous = NewClient();

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(organizer, $"{Base(contestId)}/registration")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await organizer.GetAsync($"{Base(contestId)}/participation")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"{Base(contestId)}/participation")).StatusCode);
    }

    [Fact]
    public async Task Draft_and_unknown_contests_are_not_found()
    {
        var draftId = await SeedContestAsync(ContestMode.Individual, publish: false);
        using var student = await SignedInStudentAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"{Base(draftId)}/participation")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(student, $"{Base(draftId)}/registration")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"{Base(Guid.NewGuid())}/participation")).StatusCode);
    }

    [Fact]
    public async Task Participation_must_match_the_contest_mode()
    {
        var teamContest = await SeedContestAsync(ContestMode.Team);
        var individualContest = await SeedContestAsync(ContestMode.Individual);
        using var student = await SignedInStudentAsync();

        Assert.Equal("This contest does not accept Individual registrations.", await DetailAsync(await PostAsync(student, $"{Base(teamContest)}/registration")));
        Assert.Equal("Teams can only be used in Team mode contests.", await DetailAsync(await PostAsync(student, $"{Base(individualContest)}/teams", new { name = "Null Pointers" })));
    }

    [Fact]
    public async Task Closed_registration_blocks_registering_and_team_changes()
    {
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var individualId = await SeedContestAsync(ContestMode.Individual, registrationClosed: true);
        var teamId = await SeedContestAsync(ContestMode.Team, registrationClosed: true, team: (leader.Id, [member.Id]));

        Assert.Equal("Registration is not open for this contest.", await DetailAsync(await PostAsync(leader.Client, $"{Base(individualId)}/registration")));
        Assert.Equal("Team changes are only allowed while registration is open.", await DetailAsync(await PostAsync(member.Client, $"{Base(teamId)}/team/leave")));
        Assert.Equal("Team changes are only allowed while registration is open.", await DetailAsync(await DeleteAsync(leader.Client, $"{Base(teamId)}/team")));
        Assert.Equal("Team", await KindAsync(member.Client, teamId));
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task Leader_creates_a_team_and_only_the_leader_sees_the_invitation_code()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");

        var created = await ReadJsonAsync(await PostAsync(leader.Client, $"{Base(contestId)}/teams", new { name = "  Null Pointers " }));
        var code = created.GetProperty("team").GetProperty("inviteCode").GetString()!;
        var joined = await ReadJsonAsync(await PostAsync(member.Client, $"{Base(contestId)}/teams/join", new { inviteCode = $" {code.ToLowerInvariant()} " }));
        var leaderView = await ReadJsonAsync(await leader.Client.GetAsync($"{Base(contestId)}/participation"));

        Assert.Equal(("Team", "Null Pointers", true, 10), (created.GetProperty("kind").GetString(), created.GetProperty("team").GetProperty("name").GetString(), created.GetProperty("team").GetProperty("isLeader").GetBoolean(), code.Length));
        Assert.False(joined.GetProperty("team").GetProperty("isLeader").GetBoolean());
        Assert.Equal(JsonValueKind.Null, joined.GetProperty("team").GetProperty("inviteCode").ValueKind);
        Assert.Equal([("Leader Student", true), ("Member Student", false)], Members(leaderView));
        Assert.Equal(code, leaderView.GetProperty("team").GetProperty("inviteCode").GetString());
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task Teams_are_limited_to_three_members_and_codes_to_their_contest()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var otherContestId = await SeedContestAsync(ContestMode.Team);
        var students = new List<(HttpClient Client, Guid Id)>();
        for (var i = 1; i <= 4; i++)
        {
            students.Add(await StudentAsync($"221-15-20{i}", "Student Student"));
        }

        var code = (await ReadJsonAsync(await PostAsync(students[0].Client, $"{Base(contestId)}/teams", new { name = "Full House" }))).GetProperty("team").GetProperty("inviteCode").GetString();
        await PostAsync(students[1].Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });
        await PostAsync(students[2].Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });
        var fourth = await PostAsync(students[3].Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });
        var wrongContest = await PostAsync(students[3].Client, $"{Base(otherContestId)}/teams/join", new { inviteCode = code });

        Assert.Equal("A team can have at most 3 members.", await DetailAsync(fourth));
        Assert.Equal("The invitation code is not valid for this contest.", await DetailAsync(wrongContest));
        Assert.Equal("None", await KindAsync(students[3].Client, otherContestId));
        students.ForEach(s => s.Client.Dispose());
    }

    [Fact]
    public async Task Team_names_are_unique_per_contest()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var first = await StudentAsync("221-15-301", "First Student");
        var second = await StudentAsync("221-15-302", "Second Student");

        await PostAsync(first.Client, $"{Base(contestId)}/teams", new { name = "Null Pointers" });
        var duplicate = await PostAsync(second.Client, $"{Base(contestId)}/teams", new { name = "NULL POINTERS" });

        Assert.Equal("Team name 'NULL POINTERS' is already used in this contest.", await DetailAsync(duplicate));
        first.Client.Dispose();
        second.Client.Dispose();
    }

    [Fact]
    public async Task Leader_manages_membership_and_leadership()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var third = await StudentAsync("221-15-103", "Third Student");
        var code = (await ReadJsonAsync(await PostAsync(leader.Client, $"{Base(contestId)}/teams", new { name = "Null Pointers" }))).GetProperty("team").GetProperty("inviteCode").GetString();
        await PostAsync(member.Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });
        await PostAsync(third.Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });

        var leaderLeaves = await PostAsync(leader.Client, $"{Base(contestId)}/team/leave");
        var memberRemoves = await DeleteAsync(member.Client, $"{Base(contestId)}/team/members/{third.Id}");
        var leaderRemoves = await DeleteAsync(leader.Client, $"{Base(contestId)}/team/members/{third.Id}");
        var transferred = await PostAsync(leader.Client, $"{Base(contestId)}/team/leader", new { userId = member.Id });
        var newLeaderView = await ReadJsonAsync(await member.Client.GetAsync($"{Base(contestId)}/participation"));
        var oldLeaderLeaves = await PostAsync(leader.Client, $"{Base(contestId)}/team/leave");

        Assert.Equal("The leader must transfer leadership before leaving the team.", await DetailAsync(leaderLeaves));
        Assert.Equal("Only the team leader can perform this action.", await DetailAsync(memberRemoves));
        Assert.Equal([("Leader Student", true), ("Member Student", false)], Members(await ReadJsonAsync(leaderRemoves)));
        Assert.Equal("None", await KindAsync(third.Client, contestId));
        var transferredTeam = (await ReadJsonAsync(transferred)).GetProperty("team");
        Assert.Equal((false, JsonValueKind.Null), (transferredTeam.GetProperty("isLeader").GetBoolean(), transferredTeam.GetProperty("inviteCode").ValueKind));
        Assert.Equal((true, code), (newLeaderView.GetProperty("team").GetProperty("isLeader").GetBoolean(), newLeaderView.GetProperty("team").GetProperty("inviteCode").GetString()));
        Assert.Equal("None", (await ReadJsonAsync(oldLeaderLeaves)).GetProperty("kind").GetString());
        Assert.Equal([("Member Student", true)], Members(await ReadJsonAsync(await member.Client.GetAsync($"{Base(contestId)}/participation"))));
        leader.Client.Dispose();
        member.Client.Dispose();
        third.Client.Dispose();
    }

    [Fact]
    public async Task A_leader_cannot_remove_a_member_of_another_team()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var otherLeader = await StudentAsync("221-15-102", "Other Leader");
        var otherMember = await StudentAsync("221-15-103", "Other Member");
        await PostAsync(leader.Client, $"{Base(contestId)}/teams", new { name = "Null Pointers" });
        var code = (await ReadJsonAsync(await PostAsync(otherLeader.Client, $"{Base(contestId)}/teams", new { name = "Off By One" }))).GetProperty("team").GetProperty("inviteCode").GetString();
        await PostAsync(otherMember.Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });

        var removal = await DeleteAsync(leader.Client, $"{Base(contestId)}/team/members/{otherMember.Id}");

        Assert.False(removal.IsSuccessStatusCode);
        Assert.Equal("The student is not a member of this team.", await DetailAsync(removal));
        Assert.Equal([("Other Leader", true), ("Other Member", false)], Members(await ReadJsonAsync(await otherMember.Client.GetAsync($"{Base(contestId)}/participation"))));
        leader.Client.Dispose();
        otherLeader.Client.Dispose();
        otherMember.Client.Dispose();
    }

    [Fact]
    public async Task Only_the_leader_disbands_and_disbanding_removes_the_registration()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        var code = (await ReadJsonAsync(await PostAsync(leader.Client, $"{Base(contestId)}/teams", new { name = "Null Pointers" }))).GetProperty("team").GetProperty("inviteCode").GetString();
        await PostAsync(member.Client, $"{Base(contestId)}/teams/join", new { inviteCode = code });

        var byMember = await DeleteAsync(member.Client, $"{Base(contestId)}/team");
        var byLeader = await DeleteAsync(leader.Client, $"{Base(contestId)}/team");

        Assert.Equal("Only the team leader can perform this action.", await DetailAsync(byMember));
        Assert.Equal("None", (await ReadJsonAsync(byLeader)).GetProperty("kind").GetString());
        Assert.Equal("None", await KindAsync(member.Client, contestId));
        using var organizer = await SignedInOrganizerAsync();
        Assert.Empty((await ReadJsonAsync(await organizer.GetAsync($"/api/organizer/contests/{contestId}/participants"))).EnumerateArray());
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task Organizer_sees_participants_with_names_and_student_ids_only()
    {
        var individualContest = await SeedContestAsync(ContestMode.Individual);
        var teamContest = await SeedContestAsync(ContestMode.Team);
        var solo = await StudentAsync("221-15-401", "Solo Student");
        var leader = await StudentAsync("221-15-101", "Leader Student");
        var member = await StudentAsync("221-15-102", "Member Student");
        await PostAsync(solo.Client, $"{Base(individualContest)}/registration");
        var code = (await ReadJsonAsync(await PostAsync(leader.Client, $"{Base(teamContest)}/teams", new { name = "Null Pointers" }))).GetProperty("team").GetProperty("inviteCode").GetString();
        await PostAsync(member.Client, $"{Base(teamContest)}/teams/join", new { inviteCode = code });
        using var organizer = await SignedInOrganizerAsync();
        using var student = await SignedInStudentAsync("221-15-999");

        var individualsResponse = await organizer.GetAsync($"/api/organizer/contests/{individualContest}/participants");
        var teamsResponse = await organizer.GetAsync($"/api/organizer/contests/{teamContest}/participants");
        var individuals = await ReadJsonAsync(individualsResponse);
        var teams = await ReadJsonAsync(teamsResponse);

        var individual = Assert.Single(individuals.EnumerateArray());
        Assert.Equal(("Solo Student", "221-15-401", "Active"), (individual.GetProperty("name").GetString(), individual.GetProperty("studentId").GetString(), individual.GetProperty("status").GetString()));
        var team = Assert.Single(teams.EnumerateArray());
        Assert.Equal("Null Pointers", team.GetProperty("name").GetString());
        Assert.Equal([("Leader Student", "221-15-101", true), ("Member Student", "221-15-102", false)], team.GetProperty("members").EnumerateArray().Select(m => (m.GetProperty("fullName").GetString(), m.GetProperty("studentId").GetString(), m.GetProperty("isLeader").GetBoolean())));
        Assert.DoesNotContain("@kyau.test", await individualsResponse.Content.ReadAsStringAsync());
        Assert.DoesNotContain("@kyau.test", await teamsResponse.Content.ReadAsStringAsync());
        Assert.DoesNotContain("inviteCode", await teamsResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await student.GetAsync($"/api/organizer/contests/{teamContest}/participants")).StatusCode);
        solo.Client.Dispose();
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task Requests_are_validated()
    {
        var contestId = await SeedContestAsync(ContestMode.Team);
        using var student = await SignedInStudentAsync();

        Assert.Equal(["Name"], await ErrorKeysAsync(await PostAsync(student, $"{Base(contestId)}/teams", new { name = " " })));
        Assert.Equal(["Name"], await ErrorKeysAsync(await PostAsync(student, $"{Base(contestId)}/teams", new { name = new string('n', 101) })));
        Assert.Equal(["InviteCode"], await ErrorKeysAsync(await PostAsync(student, $"{Base(contestId)}/teams/join", new { inviteCode = "" })));
        Assert.Equal(["UserId"], await ErrorKeysAsync(await PostAsync(student, $"{Base(contestId)}/team/leader", new { })));
    }

    private static string Base(Guid contestId) => $"/api/contests/{contestId}";

    private static async Task<string?> KindAsync(HttpClient client, Guid contestId) =>
        (await ReadJsonAsync(await client.GetAsync($"{Base(contestId)}/participation"))).GetProperty("kind").GetString();

    private static IReadOnlyList<(string?, bool)> Members(JsonElement participation) =>
        [.. participation.GetProperty("team").GetProperty("members").EnumerateArray().Select(m => (m.GetProperty("fullName").GetString(), m.GetProperty("isLeader").GetBoolean()))];

    private Task<(HttpClient Client, Guid Id)> StudentAsync(string studentId, string fullName = "Anika Rahman") => RegisteredStudentAsync(studentId, fullName);

    private async Task<Guid> SeedContestAsync(ContestMode mode, bool publish = true, bool registrationClosed = false, (Guid Leader, Guid[] Members)? team = null)
    {
        var createdAt = Now.AddDays(-2);
        var schedule = registrationClosed
            ? new ContestSchedule(createdAt.AddHours(1), Now.AddMinutes(-10), Now.AddDays(1), 300, null)
            : new ContestSchedule(Now.AddHours(-1), Now.AddDays(1), Now.AddDays(2), 300, null);
        var contest = Contest.Create("Participation Contest", null, mode, schedule, createdAt);
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [new("1 2", "3")], createdAt);
        if (publish)
        {
            contest.Publish(createdAt);
        }

        await using var db = Fixture.Database.CreateContext();
        db.Contests.Add(contest);
        if (team is { } seeded)
        {
            var during = schedule.RegistrationOpensAt.AddMinutes(5);
            var created = Team.Create(contest, "Seeded Team", seeded.Leader, during);
            foreach (var member in seeded.Members)
            {
                created.Join(contest, member, during);
            }

            db.Teams.Add(created);
            db.ContestRegistrations.Add(ContestRegistration.ForTeam(contest, created, during));
        }

        await db.SaveChangesAsync();
        return contest.Id;
    }
}
