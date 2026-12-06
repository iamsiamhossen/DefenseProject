using KYAUCPChapter.Core.Domain.Signals;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Signals;

public class ParticipantSignalTests
{
    [Theory]
    [InlineData(SignalKind.FullscreenExit)]
    [InlineData(SignalKind.ExternalPaste)]
    public void Signals_are_stamped_with_the_server_time_while_the_contest_runs(SignalKind kind)
    {
        var contest = PublishedContest();
        var registration = RegisterStudent(contest);
        var userId = Guid.NewGuid();

        var signal = ParticipantSignal.Record(contest, registration, userId, kind, DuringContest)!;

        Assert.Equal((kind, DuringContest, registration.Id, userId), (signal.Kind, signal.OccurredAt, signal.RegistrationId, signal.UserId));
    }

    [Fact]
    public void Nothing_is_recorded_before_the_start_or_after_the_end()
    {
        var contest = PublishedContest();
        var registration = RegisterStudent(contest);

        Assert.Null(ParticipantSignal.Record(contest, registration, Guid.NewGuid(), SignalKind.FullscreenExit, DuringRegistration));
        Assert.Null(ParticipantSignal.Record(contest, registration, Guid.NewGuid(), SignalKind.ExternalPaste, AfterContest));
    }

    [Fact]
    public void Signals_need_an_active_registration_for_this_contest_and_a_known_kind()
    {
        var contest = PublishedContest();
        var other = PublishedContest();

        Assert.Null(ParticipantSignal.Record(contest, RegisterStudent(other), Guid.NewGuid(), SignalKind.ExternalPaste, DuringContest));
        Assert.Null(ParticipantSignal.Record(contest, RegisterStudent(contest), Guid.NewGuid(), (SignalKind)9, DuringContest));
    }

    [Fact]
    public void A_window_leave_starts_three_seconds_back_and_is_timed_on_the_server_when_it_ends()
    {
        var contest = PublishedContest();
        var registration = RegisterStudent(contest);

        var leave = ParticipantSignal.Record(contest, registration, Guid.NewGuid(), SignalKind.WindowLeave, DuringContest)!;
        Assert.Equal((DuringContest.AddSeconds(-3), true), (leave.OccurredAt, leave.IsOpen));
        Assert.Equal(63, leave.AwaySecondsUntil(contest, DuringContest.AddMinutes(1)));

        Assert.True(leave.EndWindowLeave(contest, DuringContest.AddMinutes(2)));
        Assert.Equal((123, false), (leave.DurationSeconds, leave.IsOpen));
        Assert.False(leave.EndWindowLeave(contest, DuringContest.AddMinutes(5)));
    }

    [Fact]
    public void A_window_leave_still_open_at_the_end_is_counted_up_to_the_end()
    {
        var contest = PublishedContest();
        var leave = ParticipantSignal.Record(contest, RegisterStudent(contest), Guid.NewGuid(), SignalKind.WindowLeave, EndsAt.AddMinutes(-10))!;

        Assert.Equal(603, leave.AwaySecondsUntil(contest, EndsAt.AddHours(1)));
        Assert.True(leave.EndWindowLeave(contest, EndsAt.AddHours(1)));
        Assert.Equal(603, leave.DurationSeconds);
    }

    [Fact]
    public void Only_window_leaves_can_be_ended()
    {
        var contest = PublishedContest();
        var paste = ParticipantSignal.Record(contest, RegisterStudent(contest), Guid.NewGuid(), SignalKind.ExternalPaste, DuringContest)!;

        Assert.False(paste.EndWindowLeave(contest, DuringContest.AddMinutes(1)));
        Assert.Null(paste.DurationSeconds);
    }
}
