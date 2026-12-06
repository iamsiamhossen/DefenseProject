using System.Collections.Concurrent;

namespace KYAUCPChapter.Infrastructure.Judging;

public sealed class RemoteVerdictWaits
{
    private readonly ConcurrentDictionary<Guid, DateTime> _firstCheckedAt = new();

    public DateTime FirstCheckedAt(Guid submissionId, DateTime now) => _firstCheckedAt.GetOrAdd(submissionId, now);

    public void Forget(Guid submissionId) => _firstCheckedAt.TryRemove(submissionId, out _);

    public void KeepOnly(IReadOnlySet<Guid> submissionIds)
    {
        foreach (var id in _firstCheckedAt.Keys.Where(id => !submissionIds.Contains(id)))
        {
            Forget(id);
        }
    }
}
