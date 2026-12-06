using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.Core.Domain.Notices;

public sealed class Notice
{
    private Notice(Guid authorUserId, DateTime publishedAt)
    {
        Id = Guid.CreateVersion7();
        AuthorUserId = authorUserId;
        PublishedAt = publishedAt;
    }

    public Guid Id { get; private set; }

    public string Title { get; private set; } = string.Empty;

    public string Body { get; private set; } = string.Empty;

    public Guid AuthorUserId { get; private set; }

    public DateTime PublishedAt { get; private set; }

    public DateTime? UpdatedAt { get; private set; }

    public DateTime? PinnedAt { get; private set; }

    public bool IsPinned => PinnedAt is not null;

    public static Notice Publish(string title, string body, Guid authorUserId, DateTime now)
    {
        var notice = new Notice(authorUserId, Guard.Utc(now, nameof(now)));
        notice.SetContent(title, body);
        return notice;
    }

    public void Edit(string title, string body, DateTime now)
    {
        SetContent(title, body);
        UpdatedAt = Guard.Utc(now, nameof(now));
    }

    public void Pin(DateTime now) => PinnedAt ??= Guard.Utc(now, nameof(now));

    public void Unpin() => PinnedAt = null;

    private void SetContent(string title, string body)
    {
        Title = Guard.Required(title, "Title");
        Body = Guard.Required(body, "Body");
        if (Title.Length > FieldLengths.NoticeTitle)
        {
            throw new DomainException($"Title can be at most {FieldLengths.NoticeTitle} characters.");
        }

        if (Body.Length > FieldLengths.NoticeBody)
        {
            throw new DomainException("Body can be at most 20,000 characters.");
        }
    }
}
