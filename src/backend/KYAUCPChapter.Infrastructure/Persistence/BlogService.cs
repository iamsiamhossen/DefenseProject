using KYAUCPChapter.Core.Domain.Blog;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed record BlogPostSummary(Guid Id, string Title, string Summary, BlogCategory Category, string Author, DateTime PublishedAt, DateTime? UpdatedAt);

public sealed record BlogPostView(Guid Id, string Title, string Summary, BlogCategory Category, string Body, string Author, DateTime PublishedAt, DateTime? UpdatedAt);

public sealed record BlogPostContent(string Title, string Summary, BlogCategory Category, string Body);

public sealed class BlogService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<IReadOnlyList<BlogPostSummary>> ListAsync(BlogCategory? category, CancellationToken cancellationToken) =>
        await (
                from post in db.BlogPosts.AsNoTracking()
                join author in db.Users.AsNoTracking() on post.AuthorUserId equals author.Id
                where category == null || post.Category == category
                orderby post.PublishedAt descending, post.Id descending
                select new BlogPostSummary(post.Id, post.Title, post.Summary, post.Category, author.FullName, post.PublishedAt, post.UpdatedAt))
            .ToListAsync(cancellationToken);

    public Task<BlogPostView?> FindAsync(Guid id, CancellationToken cancellationToken) =>
        (
            from post in db.BlogPosts.AsNoTracking()
            join author in db.Users.AsNoTracking() on post.AuthorUserId equals author.Id
            where post.Id == id
            select new BlogPostView(post.Id, post.Title, post.Summary, post.Category, post.Body, author.FullName, post.PublishedAt, post.UpdatedAt))
        .SingleOrDefaultAsync(cancellationToken);

    public async Task<BlogPost> PublishAsync(BlogPostContent content, Guid authorUserId, CancellationToken cancellationToken)
    {
        var post = BlogPost.Publish(content.Title, content.Summary, content.Category, content.Body, authorUserId, UtcNow());
        db.BlogPosts.Add(post);
        await db.SaveChangesAsync(cancellationToken);
        return post;
    }

    public async Task<BlogPost?> EditAsync(Guid id, BlogPostContent content, CancellationToken cancellationToken)
    {
        var post = await db.BlogPosts.SingleOrDefaultAsync(p => p.Id == id, cancellationToken);
        if (post is null)
        {
            return null;
        }

        post.Edit(content.Title, content.Summary, content.Category, content.Body, UtcNow());
        await db.SaveChangesAsync(cancellationToken);
        return post;
    }

    public async Task<bool> RemoveAsync(Guid id, CancellationToken cancellationToken) =>
        await db.BlogPosts.Where(p => p.Id == id).ExecuteDeleteAsync(cancellationToken) > 0;

    private DateTime UtcNow() => timeProvider.GetUtcNow().UtcDateTime;
}
