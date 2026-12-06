using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace KYAUCPChapter.Infrastructure.Persistence;

internal static class SubmissionRowLock
{
    public static async Task<IDbContextTransaction> BeginAsync(AppDbContext db, Guid submissionId, CancellationToken cancellationToken)
    {
        var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
        try
        {
            await db.Database.ExecuteSqlAsync($"SELECT `Id` FROM `Submissions` WHERE `Id` = {submissionId} FOR UPDATE", cancellationToken);
            return transaction;
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }
}
