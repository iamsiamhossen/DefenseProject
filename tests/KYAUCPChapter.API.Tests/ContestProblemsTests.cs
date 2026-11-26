using System.Net;
using System.Text.Json;

namespace KYAUCPChapter.API.Tests;

public sealed class ContestProblemsTests(ApiFixture fixture) : WorkspaceTest(fixture)
{
    [Fact]
    public async Task Registered_student_sees_internal_problems_with_samples_but_never_hidden_tests()
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var list = await student.Client.GetAsync(Problems(seeded.ContestId));
        var detail = await student.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.InternalId}");
        var detailText = await detail.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        Assert.Equal(
            [("A", "Sum", 2000, 262144)],
            [.. (await ReadJsonAsync(list)).EnumerateArray().Select(p => (p.GetProperty("label").GetString(), p.GetProperty("title").GetString(), p.GetProperty("timeLimitMs").GetInt32(), p.GetProperty("memoryLimitKb").GetInt32()))]);
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);
        var body = JsonDocument.Parse(detailText).RootElement;
        Assert.Equal("Print a + b.\nUse 64-bit integers.", body.GetProperty("statement").GetString());
        Assert.Equal(
            [(1, "1 2", "3")],
            [.. body.GetProperty("samples").EnumerateArray().Select(s => (s.GetProperty("position").GetInt32(), s.GetProperty("input").GetString(), s.GetProperty("expectedOutput").GetString()))]);
        Assert.DoesNotContain(HiddenInput, detailText);
        Assert.DoesNotContain(HiddenOutput, detailText);
        Assert.DoesNotContain("isSample", detailText);
        student.Client.Dispose();
    }

    [Fact]
    public async Task Toph_problems_are_not_shown_to_participants()
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [student.Id]);

        var listText = await (await student.Client.GetAsync(Problems(seeded.ContestId))).Content.ReadAsStringAsync();

        Assert.DoesNotContain("Toph", listText, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(seeded.TophId.ToString(), listText);
        Assert.Equal(HttpStatusCode.NotFound, (await student.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.TophId}")).StatusCode);
        student.Client.Dispose();
    }

    [Fact]
    public async Task Every_team_member_sees_the_problems()
    {
        var leader = await StudentAsync("leader@kyau.test", "221-15-101");
        var member = await StudentAsync("member@kyau.test", "221-15-102");
        var seeded = await SeedContestAsync(Stage.Running, team: (leader.Id, [member.Id]));

        Assert.Equal(HttpStatusCode.OK, (await leader.Client.GetAsync(Problems(seeded.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await member.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.InternalId}")).StatusCode);
        leader.Client.Dispose();
        member.Client.Dispose();
    }

    [Fact]
    public async Task Only_registered_students_can_open_problems()
    {
        var registered = await StudentAsync("registered@kyau.test", "221-15-001");
        var outsider = await StudentAsync("outsider@kyau.test", "221-15-002");
        var seeded = await SeedContestAsync(Stage.Running, individuals: [registered.Id]);
        var other = await SeedContestAsync(Stage.Running, individuals: [outsider.Id]);
        using var organizer = await SignedInOrganizerAsync();
        using var anonymous = NewClient();

        Assert.Equal("Only registered participants can open this contest's problems.", await ForbiddenDetailAsync(await outsider.Client.GetAsync(Problems(seeded.ContestId))));
        Assert.Equal("Only registered participants can open this contest's problems.", await ForbiddenDetailAsync(await outsider.Client.GetAsync($"{Problems(seeded.ContestId)}/{seeded.InternalId}")));
        Assert.Equal(HttpStatusCode.NotFound, (await outsider.Client.GetAsync($"{Problems(other.ContestId)}/{seeded.InternalId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await organizer.GetAsync(Problems(seeded.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Problems(seeded.ContestId))).StatusCode);
        registered.Client.Dispose();
        outsider.Client.Dispose();
    }

    [Fact]
    public async Task Problems_open_when_the_contest_starts_and_stay_open_after_it_ends()
    {
        var student = await StudentAsync("student@kyau.test", "221-15-001");
        var beforeStart = await SeedContestAsync(Stage.BeforeStart, individuals: [student.Id]);
        var ended = await SeedContestAsync(Stage.Ended, individuals: [student.Id]);

        Assert.Equal("Problems open when the contest starts.", await ForbiddenDetailAsync(await student.Client.GetAsync(Problems(beforeStart.ContestId))));
        Assert.Equal("Problems open when the contest starts.", await ForbiddenDetailAsync(await student.Client.GetAsync($"{Problems(beforeStart.ContestId)}/{beforeStart.InternalId}")));
        Assert.Equal(HttpStatusCode.OK, (await student.Client.GetAsync($"{Problems(ended.ContestId)}/{ended.InternalId}")).StatusCode);
        student.Client.Dispose();
    }

    [Fact]
    public async Task Draft_and_unknown_contests_are_not_found()
    {
        using var student = await SignedInStudentAsync();
        var draft = await SeedContestAsync(Stage.Draft);

        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync(Problems(draft.ContestId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync($"{Problems(draft.ContestId)}/{draft.InternalId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await student.GetAsync(Problems(Guid.NewGuid()))).StatusCode);
    }
}
