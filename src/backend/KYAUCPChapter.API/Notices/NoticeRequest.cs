using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.Core.Common;

namespace KYAUCPChapter.API.Notices;

public sealed class NoticeRequest
{
    [Required(ErrorMessage = "Enter a title.")]
    [MaxLength(FieldLengths.NoticeTitle, ErrorMessage = "Use at most 200 characters.")]
    public string? Title { get; init; }

    [Required(ErrorMessage = "Write the notice.")]
    [MaxLength(FieldLengths.NoticeBody, ErrorMessage = "Use at most 20,000 characters.")]
    public string? Body { get; init; }
}
