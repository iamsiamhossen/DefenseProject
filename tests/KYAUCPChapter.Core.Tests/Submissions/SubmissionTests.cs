using KYAUCPChapter.Core.Common;
using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Scoring;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Core.Domain.Teams;
using static KYAUCPChapter.Core.Tests.TestData;

namespace KYAUCPChapter.Core.Tests.Submissions;

public class SubmissionTests
{
    private readonly Contest _contest = PublishedContest();
    private readonly Guid _student = Guid.NewGuid();
    private readonly ContestRegistration _registration;

    public SubmissionTests()
    {
        _registration = RegisterStudent(_contest, _student);
    }

    [Fact]
    public void New_submission_is_pending_with_server_received_time()
    {
        var submission = Submit();

        Assert.Equal(SubmissionStatus.Pending, submission.Status);
        Assert.Equal(DuringContest, submission.ReceivedAt);
        Assert.Equal(_student, submission.SubmittedByUserId);
        Assert.Equal(_registration.Id, submission.RegistrationId);
        Assert.False(submission.IsPractice);
        Assert.False(submission.IsResolved);
    }

    [Theory]
    [MemberData(nameof(OutsideContest))]
    public void Submissions_are_rejected_outside_running_phase(DateTime receivedAt)
    {
        Assert.Throws<DomainException>(() => Submit(receivedAt: receivedAt));
    }

    public static TheoryData<DateTime> OutsideContest => new() { StartsAt.AddTicks(-1), EndsAt };

    [Fact]
    public void Practice_submissions_open_once_the_contest_is_finalized()
    {
        var problem = _contest.Problems.Single();
        Assert.Throws<DomainException>(() => Submission.CreatePractice(_contest, problem, _student, "cpp17", "int main() {}", DuringContest));
        Assert.Throws<DomainException>(() => Submission.CreatePractice(_contest, problem, _student, "cpp17", "int main() {}", AfterContest));

        ContestFinalizer.Finalize(_contest, [], [], AfterContest);
        var practice = Submission.CreatePractice(_contest, problem, Guid.NewGuid(), "python3", "print(3)", AfterContest.AddDays(1));

        Assert.Equal((true, null, SubmissionStatus.Pending), (practice.IsPractice, practice.RegistrationId, practice.Status));
        Assert.Throws<ArgumentException>(() => ScoredSubmission.From(practice));
        Assert.Throws<DomainException>(() => Submission.CreatePractice(_contest, problem, _student, "cpp17", " ", AfterContest.AddDays(1)));
        Assert.Throws<DomainException>(() => Submission.CreatePractice(_contest, AddJudgeableProblem(DraftContest(), "Z"), _student, "cpp17", "int main() {}", AfterContest.AddDays(1)));
    }

    [Fact]
    public void Problem_must_belong_to_the_contest()
    {
        var otherProblem = AddJudgeableProblem(DraftContest(), "A");

        Assert.Throws<DomainException>(() => Submission.Create(_contest, otherProblem, _registration, null, _student, "cpp17", "code", DuringContest));
    }

    [Fact]
    public void Registration_must_belong_to_the_contest()
    {
        var other = PublishedContest();
        var otherRegistration = RegisterStudent(other, _student);

        Assert.Throws<DomainException>(() => Submission.Create(_contest, _contest.Problems.Single(), otherRegistration, null, _student, "cpp17", "code", DuringContest));
    }

    [Fact]
    public void Individual_submitter_must_be_the_registered_student()
    {
        Assert.Throws<DomainException>(() => Submit(userId: Guid.NewGuid()));
    }

    [Theory]
    [InlineData("cpp17", " ")]
    [InlineData(" ", "int main() {}")]
    public void Language_and_source_code_are_required(string language, string sourceCode)
    {
        Assert.Throws<DomainException>(() => Submission.Create(_contest, _contest.Problems.Single(), _registration, null, _student, language, sourceCode, DuringContest));
    }

    [Theory]
    [InlineData("C++17")]
    [InlineData("rust")]
    public void Only_supported_languages_are_accepted(string language)
    {
        var error = Assert.Throws<DomainException>(() => Submission.Create(_contest, _contest.Problems.Single(), _registration, null, _student, language, "code", DuringContest));

        Assert.Equal("Choose a supported language.", error.Message);
    }

    [Theory]
    [InlineData("c")]
    [InlineData("cpp17")]
    [InlineData("java")]
    [InlineData("python3")]
    public void Every_listed_language_is_accepted(string language)
    {
        Assert.Equal(language, Submission.Create(_contest, _contest.Problems.Single(), _registration, null, _student, language, "code", DuringContest).Language);
    }

    [Fact]
    public void Source_code_is_limited_to_64_KB_of_UTF8()
    {
        var atLimit = new string('a', Submission.MaxSourceCodeBytes - 2) + "é";
        var overLimit = new string('a', Submission.MaxSourceCodeBytes - 1) + "é";

        Assert.Equal(atLimit, Submit(sourceCode: atLimit).SourceCode);
        Assert.Equal("Source code must be at most 64 KB.", Assert.Throws<DomainException>(() => Submit(sourceCode: overLimit)).Message);
    }

    [Fact]
    public void Team_submission_records_the_actual_member()
    {
        var contest = PublishedContest(ContestMode.Team);
        var leader = Guid.NewGuid();
        var member = Guid.NewGuid();
        var team = Team.Create(contest, "Team", leader, DuringRegistration);
        team.Join(contest, member, DuringRegistration);
        var registration = ContestRegistration.ForTeam(contest, team, DuringRegistration);

        var submission = Submission.Create(contest, contest.Problems.Single(), registration, team, member, "cpp17", "code", DuringContest);

        Assert.Equal(member, submission.SubmittedByUserId);
        Assert.Equal(registration.Id, submission.RegistrationId);
    }

    [Fact]
    public void Team_submitter_must_be_a_member()
    {
        var contest = PublishedContest(ContestMode.Team);
        var team = Team.Create(contest, "Team", Guid.NewGuid(), DuringRegistration);
        var registration = ContestRegistration.ForTeam(contest, team, DuringRegistration);

        Assert.Throws<DomainException>(() => Submission.Create(contest, contest.Problems.Single(), registration, team, Guid.NewGuid(), "cpp17", "code", DuringContest));
    }

    [Fact]
    public void Team_submission_requires_the_registered_team()
    {
        var contest = PublishedContest(ContestMode.Team);
        var leader = Guid.NewGuid();
        var team = Team.Create(contest, "Team", leader, DuringRegistration);
        var otherTeam = Team.Create(contest, "Other", leader, DuringRegistration);
        var registration = ContestRegistration.ForTeam(contest, team, DuringRegistration);

        Assert.Throws<ArgumentException>(() => Submission.Create(contest, contest.Problems.Single(), registration, null, leader, "cpp17", "code", DuringContest));
        Assert.Throws<ArgumentException>(() => Submission.Create(contest, contest.Problems.Single(), registration, otherTeam, leader, "cpp17", "code", DuringContest));
    }

    [Fact]
    public void Internal_judging_completes_with_verdict_and_metrics()
    {
        var submission = Submit();
        var judgedAt = DuringContest.AddSeconds(3);

        submission.StartProcessing();
        submission.Complete(Verdict.WrongAnswer, 120, 2048, judgedAt);

        Assert.Equal(SubmissionStatus.Completed, submission.Status);
        Assert.Equal(Verdict.WrongAnswer, submission.Verdict);
        Assert.Equal(120, submission.ExecutionTimeMs);
        Assert.Equal(2048, submission.MemoryKb);
        Assert.Equal(judgedAt, submission.JudgedAt);
        Assert.True(submission.IsResolved);
    }

    [Fact]
    public void Compilation_error_records_no_metrics()
    {
        var submission = Submit();

        submission.StartProcessing();
        submission.Complete(Verdict.CompilationError, 450, 18432, DuringContest.AddSeconds(3));

        Assert.Equal(Verdict.CompilationError, submission.Verdict);
        Assert.Null(submission.ExecutionTimeMs);
        Assert.Null(submission.MemoryKb);
    }

    [Fact]
    public void Remote_judging_waits_for_verdict_then_completes()
    {
        var submission = Submit();

        submission.StartProcessing();
        submission.RecordRemoteSubmission("RUN-123");
        Assert.Equal(SubmissionStatus.AwaitingRemoteVerdict, submission.Status);

        submission.Complete(Verdict.Accepted, null, null, DuringContest.AddMinutes(1));

        Assert.Equal(SubmissionStatus.Completed, submission.Status);
        Assert.Equal("RUN-123", submission.RemoteSubmissionRef);
    }

    [Fact]
    public void Negative_metrics_are_rejected()
    {
        var submission = Submit();
        submission.StartProcessing();

        Assert.Throws<DomainException>(() => submission.Complete(Verdict.Accepted, -1, 0, DuringContest));
    }

    [Fact]
    public void Pending_submission_cannot_complete()
    {
        var submission = Submit();

        Assert.Throws<DomainException>(() => submission.Complete(Verdict.Accepted, 1, 1, DuringContest));
    }

    [Fact]
    public void Failure_stores_reason_without_a_verdict()
    {
        var submission = Submit();
        submission.StartProcessing();

        submission.Fail("Judge0 unavailable");

        Assert.Equal(SubmissionStatus.Failed, submission.Status);
        Assert.Equal("Judge0 unavailable", submission.FailureReason);
        Assert.Null(submission.Verdict);
        Assert.False(submission.IsResolved);
    }

    [Fact]
    public void Retry_without_remote_reference_returns_to_pending()
    {
        var submission = Submit();
        submission.StartProcessing();
        submission.Fail("Judge0 unavailable");

        submission.Retry();

        Assert.Equal(SubmissionStatus.Pending, submission.Status);
        Assert.Null(submission.FailureReason);
    }

    [Fact]
    public void Retry_with_remote_reference_resumes_polling()
    {
        var submission = Submit();
        submission.StartProcessing();
        submission.RecordRemoteSubmission("RUN-123");
        submission.Fail("Polling timed out");

        submission.Retry();

        Assert.Equal(SubmissionStatus.AwaitingRemoteVerdict, submission.Status);
        Assert.Equal("RUN-123", submission.RemoteSubmissionRef);
    }

    [Theory]
    [InlineData(Verdict.WrongAnswer, 3, 3)]
    [InlineData(Verdict.TimeLimitExceeded, 1, 1)]
    [InlineData(Verdict.MemoryLimitExceeded, 7, 7)]
    [InlineData(Verdict.RuntimeError, 2, 2)]
    [InlineData(Verdict.Accepted, 5, null)]
    [InlineData(Verdict.CompilationError, 1, null)]
    [InlineData(Verdict.WrongAnswer, null, null)]
    public void A_failing_verdict_keeps_the_number_of_the_test_it_failed_on(Verdict verdict, int? failedTest, int? expected)
    {
        var submission = Submit();
        submission.StartProcessing();

        submission.Complete(verdict, 10, 1024, DuringContest.AddSeconds(3), failedTest);

        Assert.Equal(expected, submission.FailedTestNumber);
    }

    [Fact]
    public void Failed_test_numbers_start_at_one()
    {
        var submission = Submit();
        submission.StartProcessing();

        Assert.Throws<DomainException>(() => submission.Complete(Verdict.WrongAnswer, 10, 1024, DuringContest.AddSeconds(3), 0));
        Assert.Equal(SubmissionStatus.Processing, submission.Status);
    }

    [Fact]
    public void Rejudging_a_judged_submission_clears_its_verdict_and_queues_it_again()
    {
        var problem = _contest.Problems.Single();
        var submission = Submit();
        Assert.Throws<DomainException>(() => submission.Rejudge(_contest, problem, AfterContest));

        submission.StartProcessing();
        submission.Complete(Verdict.WrongAnswer, 120, 2048, DuringContest.AddSeconds(3), 4);
        submission.Rejudge(_contest, problem, AfterContest);

        Assert.Equal((SubmissionStatus.Pending, (Verdict?)null, (int?)null, (int?)null, (DateTime?)null, (int?)null), (submission.Status, submission.Verdict, submission.ExecutionTimeMs, submission.MemoryKb, submission.JudgedAt, submission.FailedTestNumber));
        Assert.Throws<DomainException>(() => submission.Rejudge(_contest, problem, AfterContest));
        Assert.Throws<DomainException>(() => Judged(_contest, problem, _registration, DuringContest, Verdict.Accepted).Rejudge(_contest, AddJudgeableProblem(DraftContest(), "Z"), AfterContest));
    }

    [Fact]
    public void Contest_submissions_cannot_be_rejudged_after_the_final_standings_but_practice_ones_can()
    {
        var problem = _contest.Problems.Single();
        var contestSubmission = Judged(_contest, problem, _registration, DuringContest, Verdict.Accepted);
        ContestFinalizer.Finalize(_contest, [], [], AfterContest);
        var practice = Submission.CreatePractice(_contest, problem, _student, "cpp17", "int main() {}", AfterContest.AddDays(1));
        practice.StartProcessing();
        practice.Complete(Verdict.Accepted, 10, 1024, AfterContest.AddDays(1));

        Assert.Equal("The final standings are published, so contest submissions can no longer be rejudged.",
            Assert.Throws<DomainException>(() => contestSubmission.Rejudge(_contest, problem, AfterContest.AddDays(2))).Message);
        practice.Rejudge(_contest, problem, AfterContest.AddDays(2));
        Assert.Equal(SubmissionStatus.Pending, practice.Status);
    }

    [Fact]
    public void Remote_judged_submissions_cannot_be_rejudged()
    {
        var contest = DraftContest();
        var problem = contest.AddTophProblem("A", "Add Them Up", "add-them-up", "https://toph.co/p/add-them-up", Now);
        contest.Publish(Now);
        var registration = RegisterStudent(contest, _student);
        var submission = Submission.Create(contest, problem, registration, null, _student, "cpp17", "int main() {}", DuringContest);
        submission.StartProcessing();
        submission.RecordRemoteSubmission("RUN-1");
        submission.Complete(Verdict.Accepted, null, null, DuringContest.AddMinutes(1));

        Assert.Equal("Only submissions judged by the internal judge can be rejudged.",
            Assert.Throws<DomainException>(() => submission.Rejudge(contest, problem, AfterContest)).Message);
    }

    [Fact]
    public void Only_failed_submission_can_be_retried()
    {
        var submission = Submit();

        Assert.Throws<DomainException>(submission.Retry);
    }

    [Fact]
    public void Cancellation_requires_a_reason_and_records_the_actor()
    {
        var submission = Submit();
        var organizer = Guid.NewGuid();
        var cancelledAt = DuringContest.AddMinutes(5);

        Assert.Throws<DomainException>(() => submission.Cancel(" ", organizer, cancelledAt));
        submission.Cancel("Duplicate remote run", organizer, cancelledAt);

        Assert.Equal(SubmissionStatus.Cancelled, submission.Status);
        Assert.Equal("Duplicate remote run", submission.CancellationReason);
        Assert.Equal(organizer, submission.CancelledByUserId);
        Assert.Equal(cancelledAt, submission.CancelledAt);
        Assert.True(submission.IsResolved);
    }

    [Fact]
    public void Pending_submission_cannot_fail()
    {
        var submission = Submit();

        Assert.Throws<DomainException>(() => submission.Fail("Judge0 unavailable"));
    }

    [Fact]
    public void Failed_submission_can_be_cancelled()
    {
        var submission = Submit();
        submission.StartProcessing();
        submission.Fail("Judge0 unavailable");

        submission.Cancel("Problem misconfigured", Guid.NewGuid(), AfterContest);

        Assert.Equal(SubmissionStatus.Cancelled, submission.Status);
    }

    [Fact]
    public void Terminal_submissions_cannot_change()
    {
        var completed = Submit();
        completed.StartProcessing();
        completed.Complete(Verdict.Accepted, 1, 1, DuringContest);
        var cancelled = Submit();
        cancelled.Cancel("Excluded", Guid.NewGuid(), DuringContest);

        Assert.Throws<DomainException>(() => completed.Cancel("Excluded", Guid.NewGuid(), DuringContest));
        Assert.Throws<DomainException>(() => cancelled.Cancel("Again", Guid.NewGuid(), DuringContest));
        Assert.Throws<DomainException>(completed.StartProcessing);
        Assert.Throws<DomainException>(cancelled.StartProcessing);
    }

    private Submission Submit(Guid? userId = null, DateTime? receivedAt = null, string sourceCode = "int main() {}") =>
        Submission.Create(_contest, _contest.Problems.Single(), _registration, null, userId ?? _student, "cpp17", sourceCode, receivedAt ?? DuringContest);
}
