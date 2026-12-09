using KYAUCPChapter.Core.Domain.Contests;
using KYAUCPChapter.Core.Domain.Registrations;
using KYAUCPChapter.Core.Domain.Submissions;
using KYAUCPChapter.Infrastructure.Judging;
using KYAUCPChapter.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace KYAUCPChapter.Infrastructure.Tests;

public sealed class SubmissionProcessorTests(DatabaseFixture fixture) : DatabaseTest(fixture)
{
    private static readonly TimeSpan RemoteTimeout = TimeSpan.FromMinutes(30);

    private readonly MutableTime _time = new(DuringContest.AddMinutes(10));
    private Contest _contest = null!;
    private ContestRegistration _registration = null!;
    private Guid _student;

    [Fact]
    public async Task Judges_the_oldest_pending_submission_and_stores_its_verdict()
    {
        await SeedAsync();
        var first = await SubmitAsync(Internal, minute: 1, source: "first");
        var second = await SubmitAsync(Internal, minute: 2, source: "second");
        var judge = new FakeJudge(ProblemType.Internal) { OnSubmit = _ => new JudgeOutcome.Judged(Verdict.Accepted, 15, 2048) };

        Assert.True(await JudgeNextAsync(judge));

        var request = Assert.Single(judge.Requests);
        Assert.Equal((first, "cpp17", "first", 1), (request.SubmissionId, request.Language, request.SourceCode, request.Problem.TestCases.Count));
        var judged = await LoadAsync(first);
        Assert.Equal(
            (SubmissionStatus.Completed, Verdict.Accepted, 15, 2048, _time.UtcNow),
            (judged.Status, judged.Verdict, judged.ExecutionTimeMs, judged.MemoryKb, judged.JudgedAt));
        Assert.Equal(SubmissionStatus.Pending, (await LoadAsync(second)).Status);
    }

    [Fact]
    public async Task Stores_the_number_of_the_test_a_submission_failed_on()
    {
        await SeedAsync();
        var submission = await SubmitAsync(Internal, minute: 1);
        var judge = new FakeJudge(ProblemType.Internal) { OnSubmit = _ => new JudgeOutcome.Judged(Verdict.TimeLimitExceeded, 1000, 2048, 2) };

        Assert.True(await JudgeNextAsync(judge));

        var judged = await LoadAsync(submission);
        Assert.Equal((Verdict.TimeLimitExceeded, 2), (judged.Verdict, judged.FailedTestNumber));
    }

    [Fact]
    public async Task Provider_failures_and_errors_fail_the_submission_without_a_verdict()
    {
        await SeedAsync();
        var reported = await SubmitAsync(Internal, minute: 1);
        var thrown = await SubmitAsync(Internal, minute: 2);
        var judge = new FakeJudge(ProblemType.Internal)
        {
            OnSubmit = request => request.SubmissionId == reported
                ? new JudgeOutcome.ProviderFailure("Judge0 returned HTTP 503 when creating test 1")
                : throw new HttpRequestException("Connection refused")
        };

        Assert.True(await JudgeNextAsync(judge));
        Assert.True(await JudgeNextAsync(judge));

        var first = await LoadAsync(reported);
        var second = await LoadAsync(thrown);
        Assert.Equal((SubmissionStatus.Failed, null, "Judge0 returned HTTP 503 when creating test 1"), (first.Status, first.Verdict, first.FailureReason));
        Assert.Equal((SubmissionStatus.Failed, null, "The judge failed unexpectedly: Connection refused"), (second.Status, second.Verdict, second.FailureReason));
    }

    [Fact]
    public async Task Remote_reference_is_saved_before_polling_and_polling_resumes_after_a_restart()
    {
        await SeedAsync();
        var id = await SubmitAsync(Toph, minute: 1);
        SubmissionStatus? statusWhileSubmitting = null;
        var remote = new FakeRemoteJudge
        {
            OnSubmit = _ =>
            {
                statusWhileSubmitting = LoadAsync(id).GetAwaiter().GetResult().Status;
                return new JudgeOutcome.AcceptedRemotely("RUN-42");
            },
            OnCheck = _ => new JudgeOutcome.StillJudging()
        };

        Assert.True(await JudgeNextAsync(remote));
        await CheckRemoteAsync(new RemoteVerdictWaits(), remote);

        Assert.Equal(SubmissionStatus.Processing, statusWhileSubmitting);
        var awaiting = await LoadAsync(id);
        Assert.Equal((SubmissionStatus.AwaitingRemoteVerdict, "RUN-42"), (awaiting.Status, awaiting.RemoteSubmissionRef));

        var afterRestart = new FakeRemoteJudge { OnCheck = _ => new JudgeOutcome.Judged(Verdict.WrongAnswer, 120, 4096) };
        await CheckRemoteAsync(new RemoteVerdictWaits(), afterRestart);

        Assert.Equal(["RUN-42"], afterRestart.Checks);
        Assert.Empty(afterRestart.Requests);
        var judged = await LoadAsync(id);
        Assert.Equal((SubmissionStatus.Completed, Verdict.WrongAnswer, "RUN-42"), (judged.Status, judged.Verdict, judged.RemoteSubmissionRef));
    }

    [Fact]
    public async Task Remote_check_errors_are_retried_until_the_timeout_and_an_organizer_retry_resumes_polling()
    {
        await SeedAsync();
        var id = await SubmitAsync(Toph, minute: 1, remoteRef: "RUN-7");
        var waits = new RemoteVerdictWaits();
        var remote = new FakeRemoteJudge { OnCheck = _ => throw new HttpRequestException("Remote judge unavailable") };

        await CheckRemoteAsync(waits, remote);
        Assert.Equal(SubmissionStatus.AwaitingRemoteVerdict, (await LoadAsync(id)).Status);

        _time.Advance(RemoteTimeout);
        await CheckRemoteAsync(waits, remote);
        var failed = await LoadAsync(id);
        Assert.Equal(
            (SubmissionStatus.Failed, null, "RUN-7", "No remote verdict arrived within 30 minutes."),
            (failed.Status, failed.Verdict, failed.RemoteSubmissionRef, failed.FailureReason));

        await using (var db = Fixture.CreateContext())
        {
            Assert.True(await new SubmissionReviewService(db, _time).RetryAsync(_contest.Id, id, CancellationToken.None));
        }

        Assert.Equal(SubmissionStatus.AwaitingRemoteVerdict, (await LoadAsync(id)).Status);
        remote.OnCheck = _ => new JudgeOutcome.Judged(Verdict.Accepted, 50, 1024);
        await CheckRemoteAsync(waits, remote);

        Assert.Equal(["RUN-7", "RUN-7", "RUN-7"], remote.Checks);
        Assert.Equal((SubmissionStatus.Completed, Verdict.Accepted), ((await LoadAsync(id)).Status, (await LoadAsync(id)).Verdict));
    }

    [Fact]
    public async Task Interrupted_processing_is_failed_for_review_and_awaiting_remote_verdicts_are_kept()
    {
        await SeedAsync();
        var interrupted = await SubmitAsync(Internal, minute: 1, processing: true);
        var awaiting = await SubmitAsync(Toph, minute: 2, remoteRef: "RUN-9");
        var pending = await SubmitAsync(Internal, minute: 3);

        await using (var db = Fixture.CreateContext())
        {
            Assert.Equal(1, await Processor(db, new RemoteVerdictWaits()).FailInterruptedAsync(CancellationToken.None));
        }

        var failed = await LoadAsync(interrupted);
        Assert.Equal((SubmissionStatus.Failed, SubmissionProcessor.InterruptedReason), (failed.Status, failed.FailureReason));
        Assert.Equal(SubmissionStatus.AwaitingRemoteVerdict, (await LoadAsync(awaiting)).Status);
        Assert.Equal(SubmissionStatus.Pending, (await LoadAsync(pending)).Status);
    }

    [Fact]
    public async Task Submissions_without_a_configured_judge_stay_pending()
    {
        await SeedAsync();
        var toph = await SubmitAsync(Toph, minute: 1);
        var internalSubmission = await SubmitAsync(Internal, minute: 2);
        var judge = new FakeJudge(ProblemType.Internal) { OnSubmit = _ => new JudgeOutcome.Judged(Verdict.Accepted, 1, 1) };

        Assert.True(await JudgeNextAsync(judge));
        Assert.False(await JudgeNextAsync(judge));
        Assert.False(await JudgeNextAsync());

        Assert.Equal(SubmissionStatus.Pending, (await LoadAsync(toph)).Status);
        Assert.Equal(SubmissionStatus.Completed, (await LoadAsync(internalSubmission)).Status);
    }

    [Fact]
    public async Task A_result_for_a_submission_cancelled_during_judging_is_discarded()
    {
        await SeedAsync();
        var id = await SubmitAsync(Internal, minute: 1);
        var judge = new FakeJudge(ProblemType.Internal)
        {
            OnSubmit = _ =>
            {
                using var db = Fixture.CreateContext();
                new SubmissionReviewService(db, _time).CancelAsync(_contest.Id, id, "Duplicate submission", _student, CancellationToken.None).GetAwaiter().GetResult();
                return new JudgeOutcome.Judged(Verdict.Accepted, 10, 10);
            }
        };

        Assert.True(await JudgeNextAsync(judge));

        var cancelled = await LoadAsync(id);
        Assert.Equal((SubmissionStatus.Cancelled, null, "Duplicate submission"), (cancelled.Status, cancelled.Verdict, cancelled.CancellationReason));
    }

    [Fact]
    public async Task An_unusable_remote_reference_fails_the_submission()
    {
        await SeedAsync();
        var id = await SubmitAsync(Toph, minute: 1);
        var remote = new FakeRemoteJudge { OnSubmit = _ => new JudgeOutcome.AcceptedRemotely(new string('x', 101)) };

        Assert.True(await JudgeNextAsync(remote));

        var failed = await LoadAsync(id);
        Assert.Equal((SubmissionStatus.Failed, null), (failed.Status, failed.RemoteSubmissionRef));
        Assert.Equal("The judge returned an unexpected response (AcceptedRemotely).", failed.FailureReason);
    }

    private Problem Internal => _contest.Problems.Single(p => p.Type == ProblemType.Internal);

    private Problem Toph => _contest.Problems.Single(p => p.Type == ProblemType.Toph);

    private async Task SeedAsync()
    {
        var contest = NewContest();
        contest.AddInternalProblem("A", "Sum", "Print a + b.", 1000, 262144, [new("1 2", "3")], Now);
        contest.AddTophProblem("B", "Remote", "toph-1", "https://toph.co/p/toph-1", Now);
        contest.Publish(Now);
        _contest = await SaveAsync(contest);
        _student = await AddStudentAsync();
        _registration = ContestRegistration.ForStudent(_contest, _student, DuringRegistration);
        await using var db = Fixture.CreateContext();
        db.ContestRegistrations.Add(_registration);
        await db.SaveChangesAsync();
    }

    private async Task<Guid> SubmitAsync(Problem problem, int minute, string source = "int main() {}", bool processing = false, string? remoteRef = null)
    {
        var submission = Submission.Create(_contest, problem, _registration, null, _student, "cpp17", source, DuringContest.AddMinutes(minute));
        if (processing || remoteRef is not null)
        {
            submission.StartProcessing();
        }

        if (remoteRef is not null)
        {
            submission.RecordRemoteSubmission(remoteRef);
        }

        await using var db = Fixture.CreateContext();
        db.Submissions.Add(submission);
        await db.SaveChangesAsync();
        return submission.Id;
    }

    private async Task<bool> JudgeNextAsync(params IJudgeProvider[] judges)
    {
        await using var db = Fixture.CreateContext();
        return await Processor(db, new RemoteVerdictWaits(), judges).JudgeNextAsync(CancellationToken.None);
    }

    private async Task CheckRemoteAsync(RemoteVerdictWaits waits, params IJudgeProvider[] judges)
    {
        await using var db = Fixture.CreateContext();
        await Processor(db, waits, judges).CheckRemoteVerdictsAsync(CancellationToken.None);
    }

    private SubmissionProcessor Processor(AppDbContext db, RemoteVerdictWaits waits, params IJudgeProvider[] judges) =>
        new(db, judges, waits, Options.Create(new JudgingOptions { RemoteVerdictTimeout = RemoteTimeout }), _time, NullLogger<SubmissionProcessor>.Instance);

    private async Task<Submission> LoadAsync(Guid id)
    {
        await using var db = Fixture.CreateContext();
        return await db.Submissions.AsNoTracking().SingleAsync(s => s.Id == id);
    }

    private class FakeJudge(ProblemType problemType) : IJudgeProvider
    {
        public Func<JudgeRequest, JudgeOutcome> OnSubmit { get; set; } = _ => throw new InvalidOperationException("Unexpected submit.");

        public List<JudgeRequest> Requests { get; } = [];

        public ProblemType ProblemType => problemType;

        public Task<JudgeOutcome> SubmitAsync(JudgeRequest request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return Task.FromResult(OnSubmit(request));
        }
    }

    private sealed class FakeRemoteJudge() : FakeJudge(ProblemType.Toph), IRemoteJudgeProvider
    {
        public Func<string, JudgeOutcome> OnCheck { get; set; } = _ => throw new InvalidOperationException("Unexpected check.");

        public List<string> Checks { get; } = [];

        public Task<JudgeOutcome> CheckAsync(string remoteSubmissionRef, CancellationToken cancellationToken)
        {
            Checks.Add(remoteSubmissionRef);
            return Task.FromResult(OnCheck(remoteSubmissionRef));
        }
    }

    private sealed class MutableTime(DateTime utcNow) : TimeProvider
    {
        public DateTime UtcNow { get; private set; } = utcNow;

        public void Advance(TimeSpan by) => UtcNow += by;

        public override DateTimeOffset GetUtcNow() => new(UtcNow, TimeSpan.Zero);
    }
}
