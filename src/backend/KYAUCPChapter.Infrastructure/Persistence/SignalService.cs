using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Signals;
using Microsoft.EntityFrameworkCore;

namespace KYAUCPChapter.Infrastructure.Persistence;

public sealed class SignalService(AppDbContext db, TimeProvider timeProvider)
{
    public async Task<Guid?> RecordAsync(Guid contestId, Guid userId, SignalKind kind, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var contest = await db.Contests.AsNoTracking().SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        var registration = contest is null
            ? null
            : await db.ContestRegistrations.AsNoTracking()
                .ForParticipant(db, contestId, userId)
                .Where(r => r.Status == RegistrationStatus.Active)
                .SingleOrDefaultAsync(cancellationToken);
        if (contest is null || registration is null)
        {
            return null;
        }

        var signal = ParticipantSignal.Record(contest, registration, userId, kind, now);
        if (signal is null)
        {
            return null;
        }

        if (kind == SignalKind.ContestOpened)
        {
            var opened = await db.ParticipantSignals
                .Where(s => s.ContestId == contestId && s.UserId == userId && s.Kind == SignalKind.ContestOpened)
                .Select(s => (Guid?)s.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (opened is not null)
            {
                return opened;
            }
        }
        else if (await db.ParticipantSignals.CountAsync(s => s.RegistrationId == registration.Id && s.Kind != SignalKind.ContestOpened, cancellationToken) >= ParticipantSignal.MaximumPerRegistration)
        {
            return null;
        }

        db.ParticipantSignals.Add(signal);
        await db.SaveChangesAsync(cancellationToken);
        return signal.Id;
    }

    public async Task EndWindowLeaveAsync(Guid contestId, Guid userId, Guid signalId, CancellationToken cancellationToken)
    {
        var signal = await db.ParticipantSignals.SingleOrDefaultAsync(s => s.Id == signalId && s.ContestId == contestId && s.UserId == userId, cancellationToken);
        var contest = signal is null ? null : await db.Contests.AsNoTracking().SingleOrDefaultAsync(c => c.Id == contestId, cancellationToken);
        if (signal is not null && contest is not null && signal.EndWindowLeave(contest, timeProvider.GetUtcNow().UtcDateTime))
        {
            await db.SaveChangesAsync(cancellationToken);
        }
    }
}
