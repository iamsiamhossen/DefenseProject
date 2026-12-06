using System.Net;
using System.Text.Json;

namespace KYAUCPChapter.API.Tests;

public sealed class NoticeTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Organizer = "/api/organizer/notices";

    [Fact]
    public async Task Organizers_publish_edit_and_delete_notices_that_anyone_can_read()
    {
        using var organizer = await SignedInOrganizerAsync();
        var first = await ReadJsonAsync(await PostAsync(organizer, Organizer, new { title = "Practice session", body = "Room 301, **3 PM**." }));
        var second = await PostAsync(organizer, Organizer, new { title = "Contest registration open", body = "Register by Friday." });
        Assert.Equal(HttpStatusCode.Created, second.StatusCode);
        var id = first.GetProperty("id").GetString();

        using var visitor = NewClient();
        var list = await ReadJsonAsync(await visitor.GetAsync("/api/notices"));
        Assert.Equal(["Contest registration open", "Practice session"], list.EnumerateArray().Select(n => n.GetProperty("title").GetString()));
        Assert.Equal("Club Organizer", list[1].GetProperty("author").GetString());

        var edited = await SendJsonAsync(organizer, HttpMethod.Put, $"{Organizer}/{id}", new { title = "Practice session moved", body = "Room 402." });
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        var notice = await ReadJsonAsync(await visitor.GetAsync($"/api/notices/{id}"));
        Assert.Equal(("Practice session moved", "Room 402."), (notice.GetProperty("title").GetString(), notice.GetProperty("body").GetString()));
        Assert.NotEqual(JsonValueKind.Null, notice.GetProperty("updatedAt").ValueKind);

        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(organizer, $"{Organizer}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync($"/api/notices/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteAsync(organizer, $"{Organizer}/{id}")).StatusCode);
    }

    [Fact]
    public async Task Pinned_notices_come_first_until_they_are_unpinned()
    {
        using var organizer = await SignedInOrganizerAsync();
        var rules = (await ReadJsonAsync(await PostAsync(organizer, Organizer, new { title = "Contest rules", body = "Read them." }))).GetProperty("id").GetString();
        await PostAsync(organizer, Organizer, new { title = "Practice session", body = "Room 301." });
        using var visitor = NewClient();

        var pinned = await ReadJsonAsync(await PostAsync(organizer, $"{Organizer}/{rules}/pin"));
        Assert.True(pinned.GetProperty("isPinned").GetBoolean());
        var list = await ReadJsonAsync(await visitor.GetAsync("/api/notices"));
        Assert.Equal([("Contest rules", true), ("Practice session", false)], list.EnumerateArray().Select(n => (n.GetProperty("title").GetString(), n.GetProperty("isPinned").GetBoolean())));

        await PostAsync(organizer, $"{Organizer}/{rules}/unpin");
        list = await ReadJsonAsync(await visitor.GetAsync("/api/notices"));
        Assert.Equal(["Practice session", "Contest rules"], list.EnumerateArray().Select(n => n.GetProperty("title").GetString()));

        using var student = await SignedInStudentAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student, $"{Organizer}/{rules}/pin")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(organizer, $"{Organizer}/{Guid.NewGuid()}/pin")).StatusCode);
    }

    [Fact]
    public async Task Only_organizers_can_change_notices()
    {
        using var student = await SignedInStudentAsync();
        using var visitor = NewClient();
        var body = new { title = "Fake notice", body = "Not allowed." };

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student, Organizer, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(visitor, Organizer, body)).StatusCode);
    }

    [Fact]
    public async Task Notice_requests_are_validated()
    {
        using var organizer = await SignedInOrganizerAsync();

        Assert.Equal(["Body", "Title"], (await ErrorKeysAsync(await PostAsync(organizer, Organizer, new { title = "", body = (string?)null }))).Order());
        Assert.Equal(["Title"], await ErrorKeysAsync(await PostAsync(organizer, Organizer, new { title = new string('t', 201), body = "Body" })));
        Assert.Equal(HttpStatusCode.NotFound, (await SendJsonAsync(organizer, HttpMethod.Put, $"{Organizer}/{Guid.NewGuid()}", new { title = "Title", body = "Body" })).StatusCode);
    }
}
