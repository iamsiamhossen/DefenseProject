using KYAUCPChapter.Core.Domain.Contests;

namespace KYAUCPChapter.Infrastructure.Judging;

public sealed record JudgeRequest(Guid SubmissionId, string Language, string SourceCode, Problem Problem);
