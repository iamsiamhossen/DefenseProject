import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { formatDateTime } from "../contests/contestFormat";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { practiceTag, sourceTitle } from "../practice/practiceApi";
import { SubmissionResult } from "../submissions/SubmissionResult";
import { judgeIssues, judgingApi, judgingRefreshMs, type JudgeQueue, type MonitorSubmission } from "./judgingApi";
import { Panel, Stat, useNow, useVisibleRefresh, waited } from "./opsPanels";
import { statusFilters } from "./OrganizerSubmissionsPage";

export function JudgingMonitorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = statusFilters.find((filter) => filter.value === searchParams.get("status"))?.value;
  const { state, reload, replace } = useApiData(() => judgingApi.get(status), [status]);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const now = useNow();

  useEffect(() => {
    if (state.status === "ready") {
      setReceivedAt(Date.now());
    }
  }, [state]);

  useVisibleRefresh(() => judgingApi.get(status).then(replace, () => undefined), judgingRefreshMs, state.status === "ready");

  const ago = Math.max(0, Math.round((now - receivedAt) / 1000));
  const serverNow = state.status === "ready" ? Date.parse(state.data.queue.serverTime) + Math.max(0, now - receivedAt) : now;
  const filters = [{ value: undefined, label: "All" }, ...statusFilters];

  return (
    <section>
      <h1 className="text-2xl font-bold tracking-tight">Judging</h1>
      <p className="mt-1 text-sm text-muted tabular-nums" aria-live="off">
        The judge queue and the latest submissions across every contest and the Gym.
        {state.status === "ready" && ` Updated ${ago === 0 ? "just now" : `${ago} s ago`}; refreshes every 10 seconds while this tab is open.`}
      </p>

      {state.status === "loading" && <LoadingState label="Loading judging status" />}
      {state.status === "error" && (
        <div className="mt-6">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && (
        <>
          <HealthNotices queue={state.data.queue} serverNow={serverNow} />
          <QueuePanel queue={state.data.queue} serverNow={serverNow} />
          <Panel title="Latest submissions" className="mt-4">
            <div role="group" aria-label="Filter by status" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1 shadow-sm">
              {filters.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={option.value === status}
                  onClick={() => setSearchParams(option.value ? { status: option.value } : {})}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${option.value === status ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <SubmissionTable rows={state.data.submissions} />
          </Panel>
        </>
      )}
    </section>
  );
}

function HealthNotices({ queue, serverNow }: { queue: JudgeQueue; serverNow: number }) {
  const notices: ReactNode[] = judgeIssues(queue, serverNow).map((issue) =>
    issue.kind === "unconfigured" ? (
      "Judge0 isn't configured on this server, so internal submissions stay in the queue until it is."
    ) : issue.kind === "failed" ? (
      <>
        {issue.count === 1 ? "1 submission failed to judge." : `${issue.count} submissions failed to judge.`}{" "}
        <Link to="?status=Failed" className="font-medium underline">
          Show failed submissions
        </Link>
      </>
    ) : (
      `Judging is slow: the oldest waiting submission has waited ${waited(issue.waitedMs)}.`
    ),
  );

  return (
    <div role="status" className="mt-4 space-y-2">
      {notices.length === 0 ? (
        <p className="flex items-center gap-2 text-sm">
          <Pill tone="success">Healthy</Pill> Judging is keeping up and no submission has failed.
        </p>
      ) : (
        notices.map((notice, index) => (
          <p key={index} className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/8 px-4 py-2.5 text-sm">
            <Pill tone="danger">Needs attention</Pill>
            <span>{notice}</span>
          </p>
        ))
      )}
    </div>
  );
}

function QueuePanel({ queue, serverNow }: { queue: JudgeQueue; serverNow: number }) {
  return (
    <Panel title="Judge queue" className="mt-6">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="In queue" value={queue.pending} />
        <Stat label="Judging" value={queue.processing} />
        <Stat label="Waiting for remote verdict" value={queue.awaitingRemoteVerdict} />
        <Stat label="Judging failed" value={queue.failed} tone="danger" />
      </dl>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-rule pt-4 text-sm tabular-nums sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Oldest waiting</dt>
        <dd>{queue.oldestWaitingAt ? `${waited(serverNow - Date.parse(queue.oldestWaitingAt))} (received ${formatDateTime(queue.oldestWaitingAt)})` : "Nothing waiting"}</dd>
        <dt className="text-muted">Last verdict</dt>
        <dd>{queue.lastJudgedAt ? formatDateTime(queue.lastJudgedAt) : "No verdicts yet"}</dd>
        <dt className="text-muted">Judge0</dt>
        <dd>{queue.judge0Configured ? "Configured" : "Not configured"}</dd>
      </dl>
    </Panel>
  );
}

function SubmissionTable({ rows }: { rows: MonitorSubmission[] }) {
  if (rows.length === 0) {
    return <p className="mt-4 rounded-md empty-state px-4 py-8 text-center text-muted">No submissions to show.</p>;
  }

  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[48rem] text-left tabular-nums">
        <caption className="sr-only">Latest submissions</caption>
        <thead className="table-head border-b border-rule">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Received</th>
            <th scope="col" className="px-3 py-2 font-medium">Contest</th>
            <th scope="col" className="px-3 py-2 font-medium">Problem</th>
            <th scope="col" className="px-3 py-2 font-medium">Participant</th>
            <th scope="col" className="px-3 py-2 font-medium">Language</th>
            <th scope="col" className="px-3 py-2 font-medium">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {rows.map(({ contestId, contestTitle, submission, participant, failureReason, failedTestNumber }) => (
            <tr key={submission.id}>
              <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(submission.receivedAt)}</td>
              <td className="px-3 py-2">
                <Link to={`/organizer/contests/${contestId}/submissions`} className="hover:text-action">
                  {sourceTitle({ contestId, contestTitle })}
                </Link>
              </td>
              <td className="px-3 py-2">
                <span className="inline-flex items-center gap-2">
                  <ProblemBalloon label={submission.problemLabel} />
                  {submission.problemTitle}
                </span>
              </td>
              <td className="px-3 py-2">
                {participant}
                {submission.isPractice && <span className="ml-2 text-xs text-muted">{practiceTag(contestId)}</span>}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{submission.languageName}</td>
              <td className="px-3 py-2">
                <SubmissionResult submission={submission} failedTestNumber={failedTestNumber} />
                {failureReason && <p className="mt-1 max-w-xs text-xs text-muted">{failureReason}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
