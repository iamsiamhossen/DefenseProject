using KYAUCPChapter.API.Security;
using KYAUCPChapter.API.Submissions;
using KYAUCPChapter.Infrastructure.Identity;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KYAUCPChapter.API.Auth;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    AccountService accounts,
    UserManager<ApplicationUser> userManager,
    SignInManager<ApplicationUser> signInManager,
    IAntiforgery antiforgery,
    ILogger<AuthController> logger) : ControllerBase
{
    [HttpGet("antiforgery")]
    [AllowAnonymous]
    public ActionResult<AntiforgeryTokenResponse> GetAntiforgeryToken()
    {
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        return new AntiforgeryTokenResponse(tokens.RequestToken!, tokens.HeaderName!);
    }

    [HttpPost("register")]
    [EnableRateLimiting(SubmissionRateLimit.AccountPolicyName)]
    [AllowAnonymous]
    public async Task<ActionResult<CurrentUserResponse>> Register(RegisterStudentRequest request, CancellationToken cancellationToken)
    {
        var (result, user) = await accounts.RegisterStudentAsync(
            new StudentRegistration(request.FullName, request.StudentId, request.Batch, request.Department, request.Password),
            cancellationToken);
        if (!result.Succeeded)
        {
            return IdentityValidationProblem(result);
        }

        logger.LogInformation("Student account {UserId} registered", user!.Id);
        return StatusCode(StatusCodes.Status201Created, await ToResponseAsync(user));
    }

    [HttpPost("login")]
    [EnableRateLimiting(SubmissionRateLimit.AccountPolicyName)]
    [AllowAnonymous]
    public async Task<ActionResult<CurrentUserResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var user = await accounts.FindForSignInAsync(request.Identifier, cancellationToken);
        if (user?.DisabledAt is not null)
        {
            var check = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
            logger.LogWarning("Sign-in refused for disabled account {UserId}", user.Id);
            return check.Succeeded
                ? Problem(statusCode: StatusCodes.Status403Forbidden, title: StudentApprovalGate.DisabledMessage)
                : Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid student ID, email or password.");
        }

        var result = user is null
            ? Microsoft.AspNetCore.Identity.SignInResult.Failed
            : await signInManager.PasswordSignInAsync(user, request.Password, isPersistent: false, lockoutOnFailure: true);
        if (!result.Succeeded)
        {
            logger.LogWarning("Sign-in failed (locked out: {IsLockedOut})", result.IsLockedOut);
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid student ID, email or password.");
        }

        logger.LogInformation("User {UserId} signed in", user!.Id);
        return await ToResponseAsync(user);
    }

    [HttpPost("change-password")]
    [AllowedWithTemporaryPassword]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        var user = await userManager.GetUserAsync(User);
        if (user is null)
        {
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "The account is no longer available.");
        }

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            foreach (var error in result.Errors)
            {
                var key = error.Code == nameof(IdentityErrorDescriber.PasswordMismatch)
                    ? nameof(ChangePasswordRequest.CurrentPassword)
                    : nameof(ChangePasswordRequest.NewPassword);
                ModelState.AddModelError(key, error.Code == nameof(IdentityErrorDescriber.PasswordMismatch) ? "The current password is incorrect." : error.Description);
            }

            return ValidationProblem(ModelState);
        }

        await accounts.ClearMustChangePasswordAsync(user);
        await signInManager.RefreshSignInAsync(user);
        logger.LogInformation("User {UserId} changed their password", user.Id);
        return NoContent();
    }

    [HttpPost("logout")]
    [AllowedWithTemporaryPassword]
    public async Task<IActionResult> Logout()
    {
        await signInManager.SignOutAsync();
        return NoContent();
    }

    [HttpGet("me")]
    [AllowedWithTemporaryPassword]
    public async Task<ActionResult<CurrentUserResponse>> Me()
    {
        var user = await userManager.GetUserAsync(User);
        if (user is null)
        {
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "The account is no longer available.");
        }

        return await ToResponseAsync(user);
    }

    private async Task<CurrentUserResponse> ToResponseAsync(ApplicationUser user)
    {
        var roles = await userManager.GetRolesAsync(user);
        var isStudent = roles.Contains(Roles.Student);
        return new(
            user.Id,
            isStudent ? null : user.Email,
            user.FullName,
            user.StudentId,
            user.Batch,
            user.Department,
            isStudent ? user.ApprovalStatus : null,
            isStudent ? user.ApprovalReason : null,
            [.. roles],
            (await userManager.GetClaimsAsync(user)).Any(c => c.Type == TemporaryPassword.ClaimType));
    }

    private ActionResult IdentityValidationProblem(IdentityResult result)
    {
        foreach (var error in result.Errors)
        {
            var key = error.Code switch
            {
                AccountService.DuplicateStudentIdCode or AccountService.InvalidStudentIdCode => nameof(RegisterStudentRequest.StudentId),
                AccountService.InvalidBatchCode => nameof(RegisterStudentRequest.Batch),
                _ when error.Code.StartsWith("Password", StringComparison.Ordinal) => nameof(RegisterStudentRequest.Password),
                _ => string.Empty
            };
            ModelState.AddModelError(key, error.Description);
        }

        return ValidationProblem(ModelState);
    }
}
