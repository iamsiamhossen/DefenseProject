using KYAUCPChapter.Infrastructure.Identity;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace KYAUCPChapter.API.Security;

[AttributeUsage(AttributeTargets.Method)]
public sealed class AllowedWithTemporaryPasswordAttribute : Attribute;

internal sealed class RequirePasswordChangeFilter : IAuthorizationFilter
{
    public const string Title = "Set a new password before continuing.";

    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var user = context.HttpContext.User;
        if (!user.HasClaim(TemporaryPassword.ClaimType, "true"))
        {
            return;
        }

        var metadata = context.ActionDescriptor.EndpointMetadata;
        if (metadata.OfType<IAllowAnonymous>().Any() || metadata.OfType<AllowedWithTemporaryPasswordAttribute>().Any())
        {
            return;
        }

        context.Result = new ObjectResult(new ProblemDetails { Status = StatusCodes.Status403Forbidden, Title = Title })
        {
            StatusCode = StatusCodes.Status403Forbidden
        };
    }
}
