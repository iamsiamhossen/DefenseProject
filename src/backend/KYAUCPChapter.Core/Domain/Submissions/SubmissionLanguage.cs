namespace KYAUCPChapter.Core.Domain.Submissions;

public sealed record SubmissionLanguage(string Id, string Name)
{
    public static IReadOnlyList<SubmissionLanguage> All { get; } =
    [
        new("c", "C (GCC)"),
        new("cpp17", "C++17 (GCC)"),
        new("java", "Java"),
        new("python3", "Python 3")
    ];

    public static bool IsSupported(string id) => All.Any(l => l.Id == id);
}
