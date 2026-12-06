using System.ComponentModel.DataAnnotations;
using System.Text;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Judging;

namespace KYAUCPChapter.API.Submissions;

public class RunRequest : IValidatableObject
{
    [Required(ErrorMessage = "Choose a language.")]
    public string? Language { get; init; }

    [Required(ErrorMessage = "Write some code before running it.")]
    public string? SourceCode { get; init; }

    public virtual IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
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

public sealed class CustomRunRequest : RunRequest
{
    public string? Input { get; init; }

    public override IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        foreach (var result in base.Validate(validationContext))
        {
            yield return result;
        }

        if (Input is not null && Encoding.UTF8.GetByteCount(Input) > CodeRunService.MaxCustomInputBytes)
        {
            yield return new ValidationResult("Input must be at most 64 KB.", [nameof(Input)]);
        }
    }
}
