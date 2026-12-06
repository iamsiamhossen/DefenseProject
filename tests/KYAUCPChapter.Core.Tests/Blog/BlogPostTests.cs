using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Blog;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Blog;

public sealed class BlogPostTests
{
    private static readonly Guid Organizer = Guid.NewGuid();

    [Fact]
    public void Publishing_trims_the_content_and_records_the_author_and_time()
    {
        var post = BlogPost.Publish(" Segment trees ", " Range queries in O(log n). ", BlogCategory.Tutorial, "\n## Idea\n", Organizer, Now);

        Assert.Equal(
            ("Segment trees", "Range queries in O(log n).", BlogCategory.Tutorial, "## Idea", Organizer, Now, (DateTime?)null),
            (post.Title, post.Summary, post.Category, post.Body, post.AuthorUserId, post.PublishedAt, post.UpdatedAt));
    }

    [Fact]
    public void Editing_replaces_the_content_and_keeps_the_publication_time()
    {
        var post = BlogPost.Publish("ICPC trip", "Our first regional.", BlogCategory.Experience, "We went.", Organizer, Now);

        post.Edit("ICPC Dhaka regional", "What we learned.", BlogCategory.Article, "Lessons.", Now.AddDays(1));

        Assert.Equal(
            ("ICPC Dhaka regional", "What we learned.", BlogCategory.Article, "Lessons.", Now, (DateTime?)Now.AddDays(1)),
            (post.Title, post.Summary, post.Category, post.Body, post.PublishedAt, post.UpdatedAt));
    }

    [Theory]
    [InlineData(" ", "Summary", "Body", "Title is required.")]
    [InlineData("Title", "", "Body", "Summary is required.")]
    [InlineData("Title", "Summary", " ", "Body is required.")]
    public void Title_summary_and_body_are_required(string title, string summary, string body, string message)
    {
        Assert.Equal(message, Assert.Throws<DomainException>(() => BlogPost.Publish(title, summary, BlogCategory.Article, body, Organizer, Now)).Message);
    }

    [Fact]
    public void Content_has_length_limits_and_a_known_category()
    {
        var post = BlogPost.Publish(
            new string('t', FieldLengths.BlogTitle),
            new string('s', FieldLengths.BlogSummary),
            BlogCategory.Article,
            new string('b', FieldLengths.BlogBody),
            Organizer,
            Now);

        Assert.Throws<DomainException>(() => post.Edit(new string('t', FieldLengths.BlogTitle + 1), "Summary", BlogCategory.Article, "Body", Now));
        Assert.Throws<DomainException>(() => post.Edit("Title", new string('s', FieldLengths.BlogSummary + 1), BlogCategory.Article, "Body", Now));
        Assert.Throws<DomainException>(() => post.Edit("Title", "Summary", BlogCategory.Article, new string('b', FieldLengths.BlogBody + 1), Now));
        Assert.Equal("Choose a category.", Assert.Throws<DomainException>(() => post.Edit("Title", "Summary", (BlogCategory)99, "Body", Now)).Message);
    }
}
