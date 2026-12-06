using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Blog;

[ApiController]
[Route("api/organizer/blog")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerBlogController(BlogService blog, ILogger<OrganizerBlogController> logger) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<BlogPostView>> Publish(BlogPostRequest request, CancellationToken cancellationToken)
    {
        var post = await blog.PublishAsync(request.ToContent(), User.GetUserId(), cancellationToken);
        logger.LogInformation("Blog post {PostId} published", post.Id);
        return CreatedAtAction(nameof(BlogController.Get), "Blog", new { id = post.Id }, await blog.FindAsync(post.Id, cancellationToken));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<BlogPostView>> Edit(Guid id, BlogPostRequest request, CancellationToken cancellationToken)
    {
        if (await blog.EditAsync(id, request.ToContent(), cancellationToken) is null)
        {
            return NotFound();
        }

        logger.LogInformation("Blog post {PostId} edited", id);
        return (await blog.FindAsync(id, cancellationToken))!;
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        if (!await blog.RemoveAsync(id, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Blog post {PostId} deleted", id);
        return NoContent();
    }
}
