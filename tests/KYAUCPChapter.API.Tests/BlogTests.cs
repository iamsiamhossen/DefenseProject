using System.Net;
using System.Text.Json;

namespace KYAUCPChapter.API.Tests;

public sealed class BlogTests(ApiFixture fixture) : ApiTest(fixture)
{
    private const string Organizer = "/api/organizer/blog";

    [Fact]
    public async Task Organizers_publish_edit_and_delete_posts_that_anyone_can_read_and_filter()
    {
        using var organizer = await SignedInOrganizerAsync();
        var tutorial = await ReadJsonAsync(await PostAsync(organizer, Organizer, new { title = "Segment trees", summary = "Range queries.", category = "Tutorial", body = "## Idea" }));
        var experience = await PostAsync(organizer, Organizer, new { title = "ICPC trip", summary = "Our first regional.", category = "Experience", body = "We went." });
        Assert.Equal(HttpStatusCode.Created, experience.StatusCode);
        var id = tutorial.GetProperty("id").GetString();

        using var visitor = NewClient();
        var all = await ReadJsonAsync(await visitor.GetAsync("/api/blog"));
        Assert.Equal(["ICPC trip", "Segment trees"], all.EnumerateArray().Select(p => p.GetProperty("title").GetString()));
        Assert.Equal(("Range queries.", "Tutorial", "Club Organizer"), (all[1].GetProperty("summary").GetString(), all[1].GetProperty("category").GetString(), all[1].GetProperty("author").GetString()));
        Assert.False(all[1].TryGetProperty("body", out _));
        var tutorials = await ReadJsonAsync(await visitor.GetAsync("/api/blog?category=Tutorial"));
        Assert.Equal(["Segment trees"], tutorials.EnumerateArray().Select(p => p.GetProperty("title").GetString()));

        var edited = await SendJsonAsync(organizer, HttpMethod.Put, $"{Organizer}/{id}", new { title = "Segment trees, part 1", summary = "Build and query.", category = "Article", body = "## Build" });
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        var post = await ReadJsonAsync(await visitor.GetAsync($"/api/blog/{id}"));
        Assert.Equal(("Segment trees, part 1", "Article", "## Build"), (post.GetProperty("title").GetString(), post.GetProperty("category").GetString(), post.GetProperty("body").GetString()));
        Assert.NotEqual(JsonValueKind.Null, post.GetProperty("updatedAt").ValueKind);

        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(organizer, $"{Organizer}/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync($"/api/blog/{id}")).StatusCode);
    }

    [Fact]
    public async Task Only_organizers_can_change_posts()
    {
        using var student = await SignedInStudentAsync();
        using var visitor = NewClient();
        var body = new { title = "My post", summary = "Summary.", category = "Article", body = "Body." };

        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(student, Organizer, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(visitor, Organizer, body)).StatusCode);
    }

    [Fact]
    public async Task Post_requests_are_validated()
    {
        using var organizer = await SignedInOrganizerAsync();

        Assert.Equal(
            ["Body", "Category", "Summary", "Title"],
            (await ErrorKeysAsync(await PostAsync(organizer, Organizer, new { title = "", summary = "", category = (string?)null, body = "" }))).Order());
        Assert.Equal(["Summary"], await ErrorKeysAsync(await PostAsync(organizer, Organizer, new { title = "Title", summary = new string('s', 301), category = "Article", body = "Body" })));
        Assert.Equal(HttpStatusCode.NotFound, (await SendJsonAsync(organizer, HttpMethod.Put, $"{Organizer}/{Guid.NewGuid()}", new { title = "T", summary = "S", category = "Article", body = "B" })).StatusCode);
    }
}
