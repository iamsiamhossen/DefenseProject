using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Clarifications;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Scoring;
using KYAUCPChapter.Core.Domain.Teams;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Clarifications;

public class ClarificationTests
{
    private readonly Contest _contest = PublishedContest();
    private readonly Guid _student = Guid.NewGuid();
    private readonly Guid _organizer = Guid.NewGuid();
    private readonly ContestRegistration _registration;

    public ClarificationTests()
    {
        _registration = RegisterStudent(_contest, _student);
    }

    [Fact]
    public void A_question_is_open_until_answered_and_keeps_its_problem()
    {
        var problem = _contest.Problems.Single();

        var clarification = Clarification.Ask(_contest, problem.Id, _registration, null, _student, "  Is n always positive?  ", DuringContest);

        Assert.Equal(
            (ClarificationStatus.Open, problem.Id, _registration.Id, _student, "Is n always positive?", DuringContest, false),
            (clarification.Status, clarification.ProblemId, clarification.RegistrationId, clarification.AskedByUserId, clarification.Question, clarification.AskedAt, clarification.IsAnnouncement));
        Assert.Null(clarification.Answer);
        Assert.Null(clarification.Audience);
    }

    [Theory]
    [MemberData(nameof(OutsideContest))]
    public void Questions_are_only_accepted_while_the_contest_is_running(DateTime now)
    {
        var error = Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, _registration, null, _student, "When does it end?", now));
        Assert.Equal("Questions can only be sent while the contest is running.", error.Message);
    }

    public static TheoryData<DateTime> OutsideContest => new() { StartsAt.AddTicks(-1), EndsAt };

    [Fact]
    public void Questions_need_text_within_the_limit_and_a_problem_from_the_contest()
    {
        Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, _registration, null, _student, "   ", DuringContest));
        Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, _registration, null, _student, new string('x', Clarification.MaxTextLength + 1), DuringContest));
        var foreign = AddJudgeableProblem(DraftContest(), "Z");
        var error = Assert.Throws<DomainException>(() => Clarification.Ask(_contest, foreign.Id, _registration, null, _student, "About Z?", DuringContest));
        Assert.Equal("Choose a problem from this contest.", error.Message);
        Assert.Equal(Clarification.MaxTextLength, Clarification.Ask(_contest, null, _registration, null, _student, new string('x', Clarification.MaxTextLength), DuringContest).Question!.Length);
    }

    [Fact]
    public void Only_the_registered_student_or_a_team_member_can_ask()
    {
        Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, _registration, null, Guid.NewGuid(), "Question", DuringContest));
        Assert.Throws<DomainException>(() => Clarification.Ask(_contest, null, RegisterStudent(PublishedContest()), null, _student, "Question", DuringContest));

        var teamContest = PublishedContest(ContestMode.Team);
        var leader = Guid.NewGuid();
        var member = Guid.NewGuid();
        var team = Team.Create(teamContest, "Null Pointers", leader, DuringRegistration);
        team.Join(teamContest, member, DuringRegistration);
        var teamRegistration = ContestRegistration.ForTeam(teamContest, team, DuringRegistration);

        Assert.Equal(member, Clarification.Ask(teamContest, null, teamRegistration, team, member, "Question", DuringContest).AskedByUserId);
        Assert.Throws<DomainException>(() => Clarification.Ask(teamContest, null, teamRegistration, team, Guid.NewGuid(), "Question", DuringContest));
    }

    [Fact]
    public void An_organizer_answers_once_for_the_asker_or_everyone()
    {
        var clarification = Ask();
        var answeredAt = DuringContest.AddMinutes(3);

        clarification.Reply(" Yes. ", ClarificationAudience.AllParticipants, _organizer, answeredAt);

        Assert.Equal(
            (ClarificationStatus.Answered, "Yes.", ClarificationAudience.AllParticipants, _organizer, answeredAt),
            (clarification.Status, clarification.Answer, clarification.Audience, clarification.AnsweredByUserId, clarification.AnsweredAt));
        Assert.Equal("This question has already been answered.", Assert.Throws<DomainException>(() => clarification.Reply("No.", ClarificationAudience.Asker, _organizer, answeredAt)).Message);
        Assert.Equal("This question has already been answered.", Assert.Throws<DomainException>(() => clarification.Dismiss(_organizer, answeredAt)).Message);
        Assert.Throws<DomainException>(() => Ask().Reply(" ", ClarificationAudience.Asker, _organizer, answeredAt));
    }

    [Fact]
    public void A_dismissed_question_is_closed_without_an_answer()
    {
        var clarification = Ask();

        clarification.Dismiss(_organizer, DuringContest.AddMinutes(1));

        Assert.Equal((ClarificationStatus.Dismissed, null, null), (clarification.Status, clarification.Answer, clarification.Audience));
        Assert.Equal("This question has already been closed.", Assert.Throws<DomainException>(() => clarification.Reply("Yes.", ClarificationAudience.Asker, _organizer, AfterContest)).Message);
    }

    [Fact]
    public void Announcements_reach_everyone_from_publication_until_finalization()
    {
        var problem = _contest.Problems.Single();
        foreach (var now in new[] { DuringRegistration, DuringContest, AfterContest })
        {
            var announcement = Clarification.Announce(_contest, problem.Id, _organizer, "Sample 2 is corrected.", now);
            Assert.Equal(
                (true, ClarificationStatus.Answered, ClarificationAudience.AllParticipants, "Sample 2 is corrected.", now, problem.Id),
                (announcement.IsAnnouncement, announcement.Status, announcement.Audience, announcement.Answer, announcement.AnsweredAt, announcement.ProblemId));
            Assert.Null(announcement.Question);
        }

        Assert.Throws<DomainException>(() => Clarification.Announce(DraftContest(), null, _organizer, "Hello", Now));
        ContestFinalizer.Finalize(_contest, [], [], AfterContest);
        Assert.Throws<DomainException>(() => Clarification.Announce(_contest, null, _organizer, "Hello", AfterContest.AddMinutes(1)));
    }

    private Clarification Ask() => Clarification.Ask(_contest, null, _registration, null, _student, "Is the input sorted?", DuringContest);
}
