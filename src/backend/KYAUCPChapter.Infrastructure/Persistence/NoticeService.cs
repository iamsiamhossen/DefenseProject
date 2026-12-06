using KYAUCPChapter.Core.Domain.Notices;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record NoticeSummary(Guid Id, string Title, string Author, DateTime PublishedAt, DateTime? UpdatedAt, bool IsPinned);

public sealed record NoticeView(Guid Id, string Title, string Body, string Author, DateTime PublishedAt, DateTime? UpdatedAt, bool IsPinned);

public sealed class NoticeService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<IReadOnlyList<NoticeSummary>> ListAsync(CancellationToken cancellationToken) =>
        await (
                from notice in db.Notices.AsNoTracking()
                join author in db.Users.AsNoTracking() on notice.AuthorUserId equals author.Id
                orderby notice.PinnedAt == null, notice.PinnedAt descending, notice.PublishedAt descending, notice.Id descending
                select new NoticeSummary(notice.Id, notice.Title, author.FullName, notice.PublishedAt, notice.UpdatedAt, notice.PinnedAt != null))
            .ToListAsync(cancellationToken);

    public Task<NoticeView?> FindAsync(Guid id, CancellationToken cancellationToken) =>
        (
            from notice in db.Notices.AsNoTracking()
            join author in db.Users.AsNoTracking() on notice.AuthorUserId equals author.Id
            where notice.Id == id
            select new NoticeView(notice.Id, notice.Title, notice.Body, author.FullName, notice.PublishedAt, notice.UpdatedAt, notice.PinnedAt != null))
        .SingleOrDefaultAsync(cancellationToken);

    public async Task<Notice> PublishAsync(string title, string body, Guid authorUserId, CancellationToken cancellationToken)
    {
        var notice = Notice.Publish(title, body, authorUserId, UtcNow());
        db.Notices.Add(notice);
        await db.SaveChangesAsync(cancellationToken);
        return notice;
    }

    public async Task<Notice?> EditAsync(Guid id, string title, string body, CancellationToken cancellationToken)
    {
        var notice = await db.Notices.SingleOrDefaultAsync(n => n.Id == id, cancellationToken);
        if (notice is null)
        {
            return null;
        }

        notice.Edit(title, body, UtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return notice;
    }

    public async Task<bool> SetPinnedAsync(Guid id, bool pinned, CancellationToken cancellationToken)
    {
        var notice = await db.Notices.SingleOrDefaultAsync(n => n.Id == id, cancellationToken);
        if (notice is null)
        {
            return false;
        }

        if (pinned)
        {
            notice.Pin(UtcNow());
        }
        else
        {
            notice.Unpin();
        }

        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<bool> RemoveAsync(Guid id, CancellationToken cancellationToken) =>
        await db.Notices.Where(n => n.Id == id).ExecuteDeleteAsync(cancellationToken) > 0;

    private DateTime UtcNow() => timeProvider.GetUtcNow().UtcDateTime;
}
