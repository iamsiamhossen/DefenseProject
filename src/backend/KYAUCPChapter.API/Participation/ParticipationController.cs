using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.API.Security;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KYAUCPChapter.API.Participation;

public sealed class CreateTeamRequest
{
    [Required(ErrorMessage = "Enter a team name.")]
    [MaxLength(FieldLengths.TeamName, ErrorMessage = "Use at most 100 characters.")]
    public string Name { get; init; } = string.Empty;
}

public sealed class JoinTeamRequest
{
    [Required(ErrorMessage = "Enter the invitation code.")]
    [MaxLength(32, ErrorMessage = "That doesn't look like an invitation code.")]
    public string InviteCode { get; init; } = string.Empty;
}

public sealed class TransferLeadershipRequest
{
    [Required(ErrorMessage = "Choose the new leader.")]
    public Guid? UserId { get; init; }
}

[ApiController]
[Route("api/contests/{contestId:guid}")]
[Authorize(Policy = AuthorizationPolicies.Student)]
public sealed class ParticipationController(
    ContestParticipationService participation,
    ParticipationQueries queries,
    ContestQueries contests,
    ILogger<ParticipationController> logger) : ControllerBase
{
    [HttpGet("participation")]
    public Task<ActionResult<MyParticipation>> Get(Guid contestId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, null, null, cancellationToken);

    [HttpPost("registration")]
    public Task<ActionResult<MyParticipation>> Register(Guid contestId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.RegisterStudentAsync(contestId, UserId, cancellationToken), "registered individually", cancellationToken);

    [HttpDelete("registration")]
    public Task<ActionResult<MyParticipation>> Withdraw(Guid contestId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.WithdrawAsync(contestId, UserId, cancellationToken), "withdrew", cancellationToken);

    [HttpPost("teams")]
    public Task<ActionResult<MyParticipation>> CreateTeam(Guid contestId, CreateTeamRequest request, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.CreateTeamAsync(contestId, request.Name, UserId, cancellationToken), "created a team", cancellationToken);

    [HttpPost("teams/join")]
    public Task<ActionResult<MyParticipation>> JoinTeam(Guid contestId, JoinTeamRequest request, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.JoinTeamAsync(contestId, request.InviteCode, UserId, cancellationToken), "joined a team", cancellationToken);

    [HttpPost("team/leave")]
    public Task<ActionResult<MyParticipation>> LeaveTeam(Guid contestId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.LeaveTeamAsync(contestId, UserId, cancellationToken), "left a team", cancellationToken);

    [HttpDelete("team/members/{memberUserId:guid}")]
    public Task<ActionResult<MyParticipation>> RemoveMember(Guid contestId, Guid memberUserId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.RemoveMemberAsync(contestId, UserId, memberUserId, cancellationToken), "removed a team member", cancellationToken);

    [HttpPost("team/leader")]
    public Task<ActionResult<MyParticipation>> TransferLeadership(Guid contestId, TransferLeadershipRequest request, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.TransferLeadershipAsync(contestId, UserId, request.UserId!.Value, cancellationToken), "transferred team leadership", cancellationToken);

    [HttpDelete("team")]
    public Task<ActionResult<MyParticipation>> DisbandTeam(Guid contestId, CancellationToken cancellationToken) =>
        RespondAsync(contestId, () => participation.DisbandTeamAsync(contestId, UserId, cancellationToken), "disbanded a team", cancellationToken);

    private Guid UserId => User.GetUserId();

    private async Task<ActionResult<MyParticipation>> RespondAsync(Guid contestId, Func<Task>? change, string? action, CancellationToken cancellationToken)
    {
        if (await contests.FindAsync(contestId, includeDrafts: false, cancellationToken) is null)
        {
            return NotFound();
        }

        if (change is not null)
        {
            await change();
            logger.LogInformation("User {UserId} {Action} in contest {ContestId}", UserId, action, contestId);
        }

        return await queries.FindMineAsync(contestId, UserId, cancellationToken);
    }
}
