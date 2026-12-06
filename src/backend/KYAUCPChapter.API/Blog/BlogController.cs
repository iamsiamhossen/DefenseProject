using KYAUCPChapter.Core.Domain.Blog;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Blog;

[ApiController]
[Route("api/blog")]
[AllowAnonymous]
public sealed class BlogController(BlogService blog) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<BlogPostSummary>> List([FromQuery] BlogCategory? category, CancellationToken cancellationToken) =>
        blog.ListAsync(category, cancellationToken);

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<BlogPostView>> Get(Guid id, CancellationToken cancellationToken) =>
        await blog.FindAsync(id, cancellationToken) is { } post ? post : NotFound();
}
