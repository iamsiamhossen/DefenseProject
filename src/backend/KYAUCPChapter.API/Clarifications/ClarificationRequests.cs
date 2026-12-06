using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.Core.Domain.Clarifications;

namespace KYAUCPChapter.API.Clarifications;

public sealed class AskClarificationRequest
{
    public Guid? ProblemId { get; init; }

    [Required(ErrorMessage = "Write your question.")]
    [MaxLength(Clarification.MaxTextLength, ErrorMessage = "Use at most 2000 characters.")]
    public string? Question { get; init; }
}

public sealed class AnswerClarificationRequest
{
    [Required(ErrorMessage = "Write an answer.")]
    [MaxLength(Clarification.MaxTextLength, ErrorMessage = "Use at most 2000 characters.")]
    public string? Answer { get; init; }

    [Required(ErrorMessage = "Choose who sees the answer.")]
    [EnumDataType(typeof(ClarificationAudience), ErrorMessage = "Choose who sees the answer.")]
    public ClarificationAudience? Audience { get; init; }
}

public sealed class AnnouncementRequest
{
    public Guid? ProblemId { get; init; }

    [Required(ErrorMessage = "Write the announcement.")]
    [MaxLength(Clarification.MaxTextLength, ErrorMessage = "Use at most 2000 characters.")]
    public string? Text { get; init; }
}
