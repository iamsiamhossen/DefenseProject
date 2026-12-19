import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { controlClasses } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { TextArea } from "../components/TextField";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { organizerContestsApi } from "../contests/contestsApi";
import { problemsApi, type ProblemSummary } from "../problems/problemsApi";
import { fieldLimits } from "../fieldLimits";
import { historyRefreshMs } from "../submissions/SubmissionHistory";
import { resultLabel } from "../submissions/SubmissionResult";
import { SourceCodePanel } from "../submissions/SourceCodePanel";
import { formatReceivedAt, formatUsage } from "../submissions/submissionFormat";
import {
  isAwaitingResult,
  organizerSubmissionsApi,
  type OrganizerSubmission,
  type SubmissionStatus,
} from "../submissions/submissionsApi";

export const statusFilters: { value: SubmissionStatus; label: string }[] = [
  { value: "Failed", label: "Judging failed" },
  { value: "Pending", label: "In queue" },
  { value: "Processing", label: "Judging" },
  { value: "AwaitingRemoteVerdict", label: "Waiting for remote verdict" },
  { value: "Completed", label: "Judged" },
  { value: "Cancelled", label: "Cancelled" },
];

const unresolved: SubmissionStatus[] = ["Pending", "Processing", "AwaitingRemoteVerdict", "Failed"];

export function OrganizerSubmissionsPage() {
  const { contestId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = statusFilters.find((filter) => filter.value === searchParams.get("status"))?.value;
  const contest = useApiData(() => organizerContestsApi.get(contestId), [contestId]);
  const [notice, setNotice] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  if (contest.state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  const { title, phase } = contest.state.data.contest;
  const finalized = phase === "Finalized";

  function rejudged(text: string) {
    setNotice(text);
    setRefresh((current) => current + 1);
  }

  function changeFilter(value: string) {
    setNotice(null);
    setSearchParams(value ? { status: value } : {});
  }

  return (
    <section>
      <Link to={`/organizer/contests/${contestId}`} className="text-sm text-muted hover:text-action">
        {title}
      </Link>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Submissions</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Retry submissions whose judging failed, rejudge judged ones, or cancel a submission with a reason. Every submission must
        be judged or cancelled before the contest can be finalized.
      </p>
      <div className="mt-6 max-w-xs">
        <label htmlFor="status-filter" className="block font-semibold">
          Show
        </label>
        <select id="status-filter" className={`${controlClasses(false)} h-10`} value={status ?? ""} onChange={(event) => changeFilter(event.target.value)}>
          <option value="">All submissions</option>
          {statusFilters.map((filter) => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </select>
      </div>
      {notice && (
        <div className="mt-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      )}
      <RejudgePanel contestId={contestId} finalized={finalized} onDone={rejudged} />
      <ReviewList key={refresh} contestId={contestId} status={status} finalized={finalized} onChanged={setNotice} />
    </section>
  );
}

function RejudgePanel({ contestId, finalized, onDone }: { contestId: string; finalized: boolean; onDone: (notice: string) => void }) {
  const problems = useApiData(() => problemsApi.list(contestId), [contestId]);
  const [problemId, setProblemId] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const internal: ProblemSummary[] = problems.state.status === "ready" ? problems.state.data.filter((p) => p.type === "Internal") : [];
  const chosen = internal.find((p) => p.id === problemId);
  const scope = chosen ? `problem ${chosen.label} ${chosen.title}` : "every problem";

  if (internal.length === 0) {
    return null;
  }

  async function rejudge() {
    setBusy(true);
    setError(null);
    try {
      const { rejudged } = await organizerSubmissionsApi.rejudgeAll(contestId, problemId || undefined);
      setConfirming(false);
      onDone(
        rejudged === 0
          ? `No judged submissions to rejudge for ${scope}.`
          : `${rejudged === 1 ? "1 submission" : `${rejudged} submissions`} for ${scope} ${rejudged === 1 ? "is" : "are"} queued for judging again.`,
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Rejudging failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="rejudge-heading" className="mt-6 max-w-2xl rounded-xl border border-rule bg-surface px-4 py-4">
      <h2 id="rejudge-heading" className="font-bold">
        Rejudge
      </h2>
      <p className="mt-1 text-sm text-muted">
        {finalized
          ? "The final standings are published, so only submissions made after the contest can be rejudged."
          : "Runs judged submissions through the judge again, for example after a judging problem. Verdicts are cleared until the judge finishes, and the scoreboard updates with the new results."}
      </p>
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="w-full font-semibold">Rejudge every judged submission for {scope}?</p>
          <Button variant="danger" busy={busy} onClick={rejudge}>
            {busy ? "Rejudging…" : "Rejudge submissions"}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
            Keep verdicts
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-56">
            <label htmlFor="rejudge-problem" className="block text-sm font-semibold">
              Problem
            </label>
            <select id="rejudge-problem" className={`${controlClasses(false)} h-10`} value={problemId} onChange={(event) => setProblemId(event.target.value)}>
              <option value="">All problems</option>
              {internal.map((problem) => (
                <option key={problem.id} value={problem.id}>
                  {problem.label} {problem.title}
                </option>
              ))}
            </select>
          </div>
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Rejudge…
          </Button>
        </div>
      )}
    </section>
  );
}

interface ReviewListProps {
  contestId: string;
  status: SubmissionStatus | undefined;
  finalized: boolean;
  onChanged: (notice: string | null) => void;
}

function ReviewList({ contestId, status, finalized, onChanged }: ReviewListProps) {
  const { state, reload, replace } = useApiData(() => organizerSubmissionsApi.list(contestId, status), [contestId, status]);
  const awaiting = state.status === "ready" && state.data.some((item) => isAwaitingResult(item.submission));

  useEffect(() => {
    if (!awaiting) {
      return;
    }

    const timer = setInterval(() => organizerSubmissionsApi.list(contestId, status).then(replace, () => undefined), historyRefreshMs);
    return () => clearInterval(timer);
  }, [awaiting, contestId, status, replace]);

  if (state.status === "loading") {
    return <LoadingState label="Loading submissions" />;
  }

  if (state.status === "error") {
    return (
      <div className="mt-4">
        <LoadFailure error={state.error} onRetry={reload} />
      </div>
    );
  }

  if (state.data.length === 0) {
    return <p className="mt-4 text-muted">{status ? "No submissions match this filter." : "No submissions yet."}</p>;
  }

  function changed(notice: string) {
    onChanged(notice);
    organizerSubmissionsApi.list(contestId, status).then(replace, reload);
  }

  const count = state.data.length;
  return (
    <>
      <p className="mt-4 text-muted tabular-nums">{count === 1 ? "1 submission" : `${count} submissions`}</p>
      <div className="mt-2 relative overflow-x-auto card">
        <table className="w-full min-w-[56rem] text-left tabular-nums">
          <caption className="sr-only">Contest submissions</caption>
          <thead className="table-head border-b border-rule">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">Received</th>
              <th scope="col" className="px-4 py-2 font-semibold">Status</th>
              <th scope="col" className="px-4 py-2 font-semibold">Problem</th>
              <th scope="col" className="px-4 py-2 font-semibold">Participant</th>
              <th scope="col" className="px-4 py-2 font-semibold">Language</th>
              <th scope="col" className="px-4 py-2 font-semibold">Time, memory</th>
              <th scope="col" className="px-4 py-2 font-semibold">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          {state.data.map((item) => (
            <ReviewRow key={item.submission.id} contestId={contestId} item={item} finalized={finalized} onChanged={changed} />
          ))}
        </table>
      </div>
    </>
  );
}

function statusLabel({ submission, failedTestNumber }: OrganizerSubmission): { label: string; className: string } {
  switch (submission.status) {
    case "Failed":
      return { label: "Judging failed", className: "text-danger" };
    case "AwaitingRemoteVerdict":
      return { label: "Waiting for remote verdict", className: "text-muted" };
    default:
      return resultLabel(submission, failedTestNumber);
  }
}

interface ReviewRowProps {
  contestId: string;
  item: OrganizerSubmission;
  finalized: boolean;
  onChanged: (notice: string) => void;
}

function ReviewRow({ contestId, item, finalized, onChanged }: ReviewRowProps) {
  const { submission } = item;
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonErrors, setReasonErrors] = useState<string[]>([]);
  const [codeOpen, setCodeOpen] = useState(false);
  const [sourceCode, setSourceCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const { label, className } = statusLabel(item);
  const problem = `${submission.problemLabel} ${submission.problemTitle}`;
  const notes = [
    { term: "Cancellation reason", text: item.cancellationReason },
    { term: "Failure reason", text: item.failureReason },
  ].filter((note): note is { term: string; text: string } => note.text !== null);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      await organizerSubmissionsApi.retry(contestId, submission.id);
      onChanged(`The submission for ${problem} from ${item.participant} is queued for judging again.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Retrying failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function rejudge() {
    setBusy(true);
    setError(null);
    try {
      await organizerSubmissionsApi.rejudge(contestId, submission.id);
      onChanged(`The submission for ${problem} from ${item.participant} is queued for rejudging.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Rejudging failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleCode() {
    if (codeOpen) {
      setCodeOpen(false);
      return;
    }

    setCodeOpen(true);
    if (sourceCode !== null) {
      return;
    }

    setCodeError(null);
    try {
      setSourceCode((await organizerSubmissionsApi.get(contestId, submission.id)).sourceCode);
    } catch {
      setCodeError("The code couldn't be loaded. Try again.");
    }
  }

  async function cancel(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setReasonErrors(["Enter the reason for cancelling this submission."]);
      return;
    }

    setBusy(true);
    setError(null);
    setReasonErrors([]);
    try {
      await organizerSubmissionsApi.cancel(contestId, submission.id, reason.trim());
      setCancelling(false);
      setReason("");
      setBusy(false);
      onChanged(`The submission for ${problem} from ${item.participant} is cancelled.`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors.reason) {
        setReasonErrors(caught.fieldErrors.reason);
      } else {
        setError(caught instanceof ApiError ? caught.message : "Cancelling failed. Try again.");
      }
      setBusy(false);
    }
  }

  return (
    <tbody className="border-t border-rule first-of-type:border-t-0">
      <tr className="align-top">
        <td className="px-4 py-3">{formatReceivedAt(submission.receivedAt)}</td>
        <td className="px-4 py-3 whitespace-nowrap">
          <span className={`font-semibold ${className}`}>{label}</span>
        </td>
        <td className="px-4 py-3">
          <span className="flex items-center gap-2">
            <ProblemBalloon label={submission.problemLabel} />
            {submission.problemTitle}
          </span>
        </td>
        <td className="px-4 py-3">
          <span className="font-semibold">{item.participant}</span>
          {item.participant !== submission.submittedBy && <span className="block text-sm text-muted">by {submission.submittedBy}</span>}
          {submission.isPractice && <span className="block text-sm text-muted">After the contest</span>}
        </td>
        <td className="px-4 py-3 whitespace-nowrap">{submission.languageName}</td>
        <td className="px-4 py-3 whitespace-nowrap text-muted">{formatUsage(submission.executionTimeMs, submission.memoryKb)}</td>
        <td className="px-4 py-3">
          {!cancelling && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                aria-expanded={codeOpen}
                onClick={toggleCode}
                aria-label={codeOpen ? `Hide the code of the submission for ${problem} from ${item.participant}` : `View the code of the submission for ${problem} from ${item.participant}`}
              >
                {codeOpen ? "Hide code" : "View code"}
              </Button>
              {submission.status === "Failed" && (
                <Button busy={busy} onClick={retry} aria-label={`Retry the submission for ${problem} from ${item.participant}`}>
                  Retry
                </Button>
              )}
              {submission.status === "Completed" && (submission.isPractice || !finalized) && (
                <Button
                  variant="secondary"
                  busy={busy}
                  onClick={rejudge}
                  aria-label={`Rejudge the submission for ${problem} from ${item.participant}`}
                >
                  Rejudge
                </Button>
              )}
              {unresolved.includes(submission.status) && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setCancelling(true)}
                  aria-label={`Cancel the submission for ${problem} from ${item.participant}`}
                >
                  Cancel…
                </Button>
              )}
            </div>
          )}
        </td>
      </tr>
      {notes.length > 0 && (
        <tr>
          <td colSpan={7} className="px-4 pb-3 text-muted">
            <div className="w-0 min-w-full space-y-1 break-words">
              {notes.map((note) => (
                <p key={note.term}>
                  <span className="font-semibold text-ink">{note.term}:</span> {note.text}
                </p>
              ))}
            </div>
          </td>
        </tr>
      )}
      {codeOpen && (
        <tr>
          <td colSpan={7} className="px-4 pb-4">
            <div className="w-0 min-w-full">
              {codeError ? (
                <Alert tone="error">{codeError}</Alert>
              ) : sourceCode === null ? (
                <LoadingState label="Loading the code" />
              ) : (
                <SourceCodePanel sourceCode={sourceCode} />
              )}
            </div>
          </td>
        </tr>
      )}
      {(cancelling || error) && (
        <tr>
          <td colSpan={7} className="bg-ground px-4 py-4">
            {error && <Alert tone="error">{error}</Alert>}
            {cancelling && (
              <form onSubmit={cancel} noValidate className={`max-w-xl ${error ? "mt-3" : ""}`}>
                <TextArea
                  label={`Reason for cancelling the submission for ${problem} from ${item.participant}`}
                  hint="Participants don't see this reason. It's kept for the contest record."
                  value={reason}
                  maxLength={fieldLimits.cancellationReason}
                  errors={reasonErrors}
                  onChange={(event) => setReason(event.target.value)}
                />
                <div className="mt-3 flex flex-wrap gap-3">
                  <Button type="submit" variant="danger" busy={busy}>
                    {busy ? "Cancelling…" : "Cancel submission"}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      setCancelling(false);
                      setReason("");
                      setReasonErrors([]);
                    }}
                  >
                    Keep submission
                  </Button>
                </div>
              </form>
            )}
          </td>
        </tr>
      )}
    </tbody>
  );
}
