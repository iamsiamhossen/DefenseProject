using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Submissions;

[ApiController]
[Route("api/organizer/contests/{contestId:guid}/submissions")]
[Authorize(Policy = AuthorizationPolicies.Organizer)]
public sealed class OrganizerSubmissionsController(
    ContestQueries contests,
    SubmissionQueries submissions,
    SubmissionReviewService review,
    ILogger<OrganizerSubmissionsController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<OrganizerSubmissionView>>> List(Guid contestId, SubmissionStatus? status, CancellationToken cancellationToken)
    {
        if (await contests.FindAsync(contestId, includeDrafts: true, cancellationToken) is null)
        {
            return NotFound();
        }

        return await submissions.ListForOrganizerAsync(contestId, status, cancellationToken);
    }

    [HttpGet("{submissionId:guid}")]
    public async Task<ActionResult<OrganizerSubmissionDetailView>> Get(Guid contestId, Guid submissionId, CancellationToken cancellationToken)
    {
        var submission = await submissions.FindForOrganizerAsync(contestId, submissionId, cancellationToken);
        return submission is null ? NotFound() : submission;
    }

    [HttpPost("{submissionId:guid}/retry")]
    public async Task<IActionResult> Retry(Guid contestId, Guid submissionId, CancellationToken cancellationToken)
    {
        if (!await review.RetryAsync(contestId, submissionId, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Submission {SubmissionId} retried by organizer {UserId}", submissionId, User.GetUserId());
        return NoContent();
    }

    [HttpPost("{submissionId:guid}/rejudge")]
    public async Task<IActionResult> Rejudge(Guid contestId, Guid submissionId, CancellationToken cancellationToken)
    {
        if (await review.RejudgeAsync(contestId, submissionId, problemId: null, cancellationToken) is null)
        {
            return NotFound();
        }

        logger.LogInformation("Submission {SubmissionId} sent for rejudging by organizer {UserId}", submissionId, User.GetUserId());
        return NoContent();
    }

    [HttpPost("rejudge")]
    public async Task<ActionResult<RejudgeResponse>> RejudgeAll(Guid contestId, [FromQuery] Guid? problemId, CancellationToken cancellationToken)
    {
        if (await review.RejudgeAsync(contestId, submissionId: null, problemId, cancellationToken) is not { } count)
        {
            return NotFound();
        }

        logger.LogInformation("{Count} submissions in contest {ContestId} (problem {ProblemId}) sent for rejudging by organizer {UserId}", count, contestId, problemId, User.GetUserId());
        return new RejudgeResponse(count);
    }

    [HttpPost("{submissionId:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid contestId, Guid submissionId, CancelSubmissionRequest request, CancellationToken cancellationToken)
    {
        var organizerId = User.GetUserId();
        if (!await review.CancelAsync(contestId, submissionId, request.Reason!, organizerId, cancellationToken))
        {
            return NotFound();
        }

        logger.LogInformation("Submission {SubmissionId} cancelled by organizer {UserId}", submissionId, organizerId);
        return NoContent();
    }
}

public sealed class CancelSubmissionRequest
{
    [Required(ErrorMessage = "Enter the reason for cancelling this submission.")]
    [MaxLength(FieldLengths.CancellationReason, ErrorMessage = "Use at most 500 characters.")]
    public string? Reason { get; init; }
}

public sealed record RejudgeResponse(int Rejudged);
