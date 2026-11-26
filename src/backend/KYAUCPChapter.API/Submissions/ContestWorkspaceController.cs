using KYAUCPChapter.API.Security;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KYAUCPChapter.API.Submissions;

[ApiController]
[Route("api/contests/{contestId:guid}")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class ContestWorkspaceController(
    ContestQueries contests,
    ParticipationQueries participation,
    ParticipantProblemQueries problems,
    SubmissionService submissionService,
    SubmissionQueries submissions,
    TimeProvider timeProvider,
    ILogger<ContestWorkspaceController> logger) : ControllerBase
{
    [HttpGet("problems")]
    public async Task<ActionResult<IReadOnlyList<ParticipantProblemSummary>>> ListProblems(Guid contestId, CancellationToken cancellationToken) =>
        await DenyAsync(contestId, cancellationToken) ?? Ok(await problems.ListAsync(contestId, cancellationToken));

    [HttpGet("problems/{problemId:guid}")]
    public async Task<ActionResult<ParticipantProblem>> GetProblem(Guid contestId, Guid problemId, CancellationToken cancellationToken)
    {
        if (await DenyAsync(contestId, cancellationToken) is { } denied)
        {
            return denied;
        }

        var problem = await problems.FindAsync(contestId, problemId, cancellationToken);
        return problem is null ? NotFound() : problem;
    }

    [HttpPost("problems/{problemId:guid}/submissions")]
    [EnableRateLimiting(SubmissionRateLimit.PolicyName)]
    public async Task<ActionResult<SubmissionView>> Submit(Guid contestId, Guid problemId, SubmitRequest request, CancellationToken cancellationToken)
    {
        if (await DenyAsync(contestId, cancellationToken) is { } denied)
        {
            return denied;
        }

        var userId = User.GetUserId();
        var submission = await submissionService.SubmitAsync(contestId, problemId, userId, request.Language!, request.SourceCode!, cancellationToken);
        if (submission is null)
        {
            return NotFound();
        }

        logger.LogInformation("Submission {SubmissionId} received for problem {ProblemId} in contest {ContestId}", submission.Id, problemId, contestId);
        var view = await submissions.FindForParticipantAsync(contestId, userId, submission.Id, cancellationToken);
        return CreatedAtAction(nameof(GetSubmission), new { contestId, submissionId = submission.Id }, view!.Submission);
    }

    [HttpGet("submissions")]
    public async Task<ActionResult<IReadOnlyList<SubmissionView>>> ListSubmissions(Guid contestId, [FromQuery] Guid? problemId, CancellationToken cancellationToken) =>
        await DenyAsync(contestId, cancellationToken) ?? Ok(await submissions.ListForParticipantAsync(contestId, User.GetUserId(), problemId, cancellationToken));

    [HttpGet("submissions/{submissionId:guid}")]
    public async Task<ActionResult<SubmissionDetailView>> GetSubmission(Guid contestId, Guid submissionId, CancellationToken cancellationToken)
    {
        if (await DenyAsync(contestId, cancellationToken) is { } denied)
        {
            return denied;
        }

        var submission = await submissions.FindForParticipantAsync(contestId, User.GetUserId(), submissionId, cancellationToken);
        return submission is null ? NotFound() : submission;
    }

    private async Task<ActionResult?> DenyAsync(Guid contestId, CancellationToken cancellationToken)
    {
        var contest = await contests.FindAsync(contestId, includeDrafts: false, cancellationToken);
        if (contest is null)
        {
            return NotFound();
        }

        if (!await participation.IsParticipantAsync(contestId, User.GetUserId(), cancellationToken))
        {
            return Problem(statusCode: StatusCodes.Status403Forbidden, detail: "Only registered participants can open this contest's problems.");
        }

        if (!contest.AreProblemsVisibleToParticipants(timeProvider.GetUtcNow().UtcDateTime))
        {
            return Problem(statusCode: StatusCodes.Status403Forbidden, detail: "Problems open when the contest starts.");
        }

        return null;
    }
}
