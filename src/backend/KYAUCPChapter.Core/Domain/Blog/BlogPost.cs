using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.Core.Domain.Blog;

public enum BlogCategory
{
    Article,
    Tutorial,
    Experience
}

public sealed class BlogPost
{
    private BlogPost(Guid authorUserId, DateTime publishedAt)
    {
        Id = Guid.CreateVersion7();
        AuthorUserId = authorUserId;
        PublishedAt = publishedAt;
    }

    public Guid Id { get; private set; }

    public string Title { get; private set; } = string.Empty;

    public string Summary { get; private set; } = string.Empty;

    public BlogCategory Category { get; private set; }

    public string Body { get; private set; } = string.Empty;

    public Guid AuthorUserId { get; private set; }

    public DateTime PublishedAt { get; private set; }

    public DateTime? UpdatedAt { get; private set; }

    public static BlogPost Publish(string title, string summary, BlogCategory category, string body, Guid authorUserId, DateTime now)
    {
        var post = new BlogPost(authorUserId, Guard.Utc(now, nameof(now)));
        post.SetContent(title, summary, category, body);
        return post;
    }

    public void Edit(string title, string summary, BlogCategory category, string body, DateTime now)
    {
        SetContent(title, summary, category, body);
        UpdatedAt = Guard.Utc(now, nameof(now));
    }

    private void SetContent(string title, string summary, BlogCategory category, string body)
    {
        if (!Enum.IsDefined(category))
        {
            throw new DomainException("Choose a category.");
        }

        Title = Limited(Guard.Required(title, "Title"), FieldLengths.BlogTitle, "Title can be at most 200 characters.");
        Summary = Limited(Guard.Required(summary, "Summary"), FieldLengths.BlogSummary, "Summary can be at most 300 characters.");
        Body = Limited(Guard.Required(body, "Body"), FieldLengths.BlogBody, "Body can be at most 50,000 characters.");
        Category = category;
    }

    private static string Limited(string value, int maxLength, string message) =>
        value.Length <= maxLength ? value : throw new DomainException(message);
}
