using System.ComponentModel.DataAnnotations;
using System.Text;
using KYAUCPChapter.Core.Domain.Submissions;

namespace KYAUCPChapter.API.Submissions;

public sealed class SubmitRequest : IValidatableObject
{
    [Required(ErrorMessage = "Choose a language.")]
    public string? Language { get; init; }

    [Required(ErrorMessage = "Write your solution before submitting.")]
    public string? SourceCode { get; init; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Language is not null && !SubmissionLanguage.IsSupported(Language))
        {
            yield return new ValidationResult("Choose a supported language.", [nameof(Language)]);
        }

        if (SourceCode is not null && Encoding.UTF8.GetByteCount(SourceCode) > Submission.MaxSourceCodeBytes)
        {
            yield return new ValidationResult("Source code must be at most 64 KB.", [nameof(SourceCode)]);
        }
    }
}
