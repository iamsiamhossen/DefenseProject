using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Clarifications;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Scoring;
using KYAUCPChapter.Core.Domain.Submissions;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Registrations;

public class RegistrationStatusTests
{
    private readonly Contest _contest = PublishedContest();
    private readonly Guid _student = Guid.NewGuid();
    private readonly Guid _organizer = Guid.NewGuid();
    private readonly ContestRegistration _registration;

    public RegistrationStatusTests()
    {
        _registration = RegisterStudent(_contest, _student);
    }

    [Fact]
    public void A_new_registration_is_active()
    {
        Assert.Equal((RegistrationStatus.Active, null, null, null), (_registration.Status, _registration.StatusReason, _registration.StatusChangedByUserId, _registration.StatusChangedAt));
    }

    [Fact]
    public void Organizers_withdraw_only_before_the_contest_starts_and_record_why()
    {
        var error = Assert.Throws<DomainException>(() => _registration.Withdraw(_contest, "No-show", _organizer, DuringContest));
        Assert.Equal("Registrations can only be withdrawn before the contest starts. Disqualify the participant instead.", error.Message);

        _registration.Withdraw(_contest, "  Registered twice  ", _organizer, DuringRegistration);

        Assert.Equal(
            (RegistrationStatus.Withdrawn, "Registered twice", _organizer, DuringRegistration),
            (_registration.Status, _registration.StatusReason, _registration.StatusChangedByUserId, _registration.StatusChangedAt));
        Assert.Equal("Only an active registration can be withdrawn.", Assert.Throws<DomainException>(() => _registration.Withdraw(_contest, "Again", _organizer, DuringRegistration)).Message);
        Assert.Equal("The organizers withdrew this registration.", Assert.Throws<DomainException>(() => _registration.EnsureCanWithdraw(_contest, DuringRegistration)).Message);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void A_reason_is_required(string reason)
    {
        Assert.Throws<DomainException>(() => _registration.Withdraw(_contest, reason, _organizer, DuringRegistration));
        Assert.Throws<DomainException>(() => _registration.Disqualify(_contest, new string('x', ContestRegistration.MaxReasonLength + 1), _organizer, DuringContest));
        Assert.Equal(RegistrationStatus.Active, _registration.Status);
    }

    [Fact]
    public void Disqualification_is_allowed_from_the_start_until_finalization()
    {
        Assert.Throws<DomainException>(() => _registration.Disqualify(_contest, "Plagiarism", _organizer, DuringRegistration));

        _registration.Disqualify(_contest, "Plagiarism", _organizer, AfterContest);

        Assert.Equal(RegistrationStatus.Disqualified, _registration.Status);
        Assert.Equal("Only an active registration can be disqualified.", Assert.Throws<DomainException>(() => _registration.Disqualify(_contest, "Again", _organizer, AfterContest)).Message);

        var other = RegisterStudent(_contest);
        ContestFinalizer.Finalize(_contest, [], [], AfterContest);
        var error = Assert.Throws<DomainException>(() => other.Disqualify(_contest, "Late", _organizer, AfterContest.AddMinutes(1)));
        Assert.Equal("Participants can only be disqualified after the contest starts and before the final standings are published.", error.Message);
    }

    [Fact]
    public void Reinstating_follows_the_same_contest_rules()
    {
        Assert.Equal("This registration is already active.", Assert.Throws<DomainException>(() => _registration.Reinstate(_contest, "Mistake", _organizer, DuringRegistration)).Message);

        _registration.Withdraw(_contest, "Duplicate", _organizer, DuringRegistration);
        Assert.Equal(
            "A withdrawn registration can only be reinstated before the contest starts.",
            Assert.Throws<DomainException>(() => _registration.Reinstate(_contest, "Mistake", _organizer, DuringContest)).Message);
        _registration.Reinstate(_contest, "Withdrawn by mistake", _organizer, DuringRegistration.AddMinutes(5));
        Assert.Equal((RegistrationStatus.Active, "Withdrawn by mistake"), (_registration.Status, _registration.StatusReason));

        _registration.Disqualify(_contest, "Plagiarism", _organizer, DuringContest);
        _registration.Reinstate(_contest, "Appeal accepted", _organizer, AfterContest);
        Assert.Equal(RegistrationStatus.Active, _registration.Status);
    }

    [Fact]
    public void A_disqualified_participant_cannot_submit_or_ask()
    {
        _registration.Disqualify(_contest, "Plagiarism", _organizer, DuringContest);
        var problem = _contest.Problems.Single();

        Assert.Throws<DomainException>(() => Submission.Create(_contest, problem, _registration, null, _student, "cpp17", "int main() {}", DuringContest));
        Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, _registration, null, _student, "Why?", DuringContest));
    }

    [Fact]
    public void Disqualified_entries_are_listed_after_ranked_ones_without_a_rank()
    {
        var problem = _contest.Problems.Single();
        var cheater = RegisterStudent(_contest);
        var honest = RegisterStudent(_contest);
        var idle = RegisterStudent(_contest);
        var solved = Judged(_contest, problem, cheater, DuringContest, Verdict.Accepted);
        var slower = Judged(_contest, problem, honest, DuringContest.AddMinutes(10), Verdict.Accepted);
        ScoreboardEntry[] entries = [new(cheater.Id, "Cheater", IsDisqualified: true), new(honest.Id, "Honest"), new(idle.Id, "Idle")];

        var rows = ScoreboardCalculator.CalculateFull(_contest, entries, Scored(solved, slower));

        Assert.Equal([("Honest", (int?)1), ("Idle", 2), ("Cheater", null)], rows.Select(r => (r.DisplayName, r.Rank)));
        Assert.Equal(1, rows[2].SolvedCount);

        cheater.Disqualify(_contest, "Plagiarism", _organizer, AfterContest);
        var standings = ContestFinalizer.Finalize(_contest, entries, Scored(solved, slower), AfterContest);
        Assert.Null(standings.Single(s => s.RegistrationId == cheater.Id).Rank);
    }
}
