using System.ComponentModel.DataAnnotations;
using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Blog;
using KYAUCPChapter.Infrastructure.Persistence;

namespace KYAUCPChapter.API.Blog;

public sealed class BlogPostRequest
{
    [Required(ErrorMessage = "Enter a title.")]
    [MaxLength(FieldLengths.BlogTitle, ErrorMessage = "Use at most 200 characters.")]
    public string? Title { get; init; }

    [Required(ErrorMessage = "Write a short summary.")]
    [MaxLength(FieldLengths.BlogSummary, ErrorMessage = "Use at most 300 characters.")]
    public string? Summary { get; init; }

    [Required(ErrorMessage = "Choose a category.")]
    [EnumDataType(typeof(BlogCategory), ErrorMessage = "Choose a category.")]
    public BlogCategory? Category { get; init; }

    [Required(ErrorMessage = "Write the post.")]
    [MaxLength(FieldLengths.BlogBody, ErrorMessage = "Use at most 50,000 characters.")]
    public string? Body { get; init; }

    public BlogPostContent ToContent() => new(Title!, Summary!, Category!.Value, Body!);
}
