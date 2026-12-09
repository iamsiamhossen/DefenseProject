import { MonitorUp } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { formatDateTime } from "../contests/contestFormat";
import { organizerContestsApi } from "../contests/contestsApi";
import { PhasePill } from "../contests/PhasePill";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { liveApi, liveRefreshMs, slowJudgingMs, type LiveOperations, type NotArrived } from "./liveApi";
import { Countdown, formatCountdown } from "../components/Countdown";
import { Panel, Stat, useNow, useVisibleRefresh, waited } from "./opsPanels";
import { SubmissionPaceChart } from "./SubmissionPaceChart";

function useLiveOperations(contestId: string) {
  const result = useApiData(() => liveApi.get(contestId), [contestId]);
  const { state, replace } = result;
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const live = state.status === "ready" && (state.data.phase === "Running" || state.data.phase === "Ended");

  useEffect(() => {
    if (state.status === "ready") {
      setReceivedAt(Date.now());
    }
  }, [state]);

  useVisibleRefresh(() => liveApi.get(contestId).then(replace, () => undefined), liveRefreshMs, live);

  return { ...result, receivedAt };
}

export function LiveOperationsPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => organizerContestsApi.get(contestId), [contestId]);
  const { state, reload, receivedAt } = useLiveOperations(contestId);
  const now = useNow();

  if (contest.state.status === "loading" || state.status === "loading") {
    return <LoadingState label="Loading live operations" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const data = state.data;
  const title = contest.state.data.contest.title;
  const serverNow = Date.parse(data.serverTime) + Math.max(0, now - receivedAt);
  const ago = Math.max(0, Math.round((now - receivedAt) / 1000));

  return (
    <section>
      <Link to={`/organizer/contests/${contestId}`} className="text-sm text-muted hover:text-action">
        {title}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Live operations</h1>
        <PhasePill phase={data.phase} />
        <a
          href={`/contests/${contestId}/scoreboard/screen`}
          target="_blank"
          rel="noopener"
          className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-action hover:underline"
        >
          <MonitorUp aria-hidden="true" className="size-4" />
          Big screen
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      <p className="mt-1 text-sm text-muted tabular-nums" aria-live="off">
        {data.phase === "Running" || data.phase === "Ended"
          ? `Updated ${ago === 0 ? "just now" : `${ago} s ago`}. Refreshes every 10 seconds while this tab is open.`
          : "This dashboard updates while the contest runs and until the final standings are published."}
      </p>

      <HealthNotices data={data} serverNow={serverNow} contestId={contestId} />

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ClockPanel data={data} serverNow={serverNow} />
        <QueuePanel data={data} serverNow={serverNow} contestId={contestId} />
      </div>

      {(data.phase === "Running" || data.phase === "Ended") && (
        <Panel title="Not arrived" className="mt-4">
          <NotArrivedList notArrived={data.notArrived} />
        </Panel>
      )}

      <Panel title="Problems" className="mt-4">
        <ProblemTable data={data} />
      </Panel>

      <Panel title="Submissions over time" className="mt-4">
        {data.timeline.length === 0 ? (
          <p className="text-sm text-muted">The chart starts when the contest starts.</p>
        ) : (
          <SubmissionPaceChart buckets={data.timeline} bucketMinutes={data.bucketMinutes} />
        )}
      </Panel>
    </section>
  );
}

function NotArrivedList({ notArrived }: { notArrived: NotArrived[] }) {
  if (notArrived.length === 0) {
    return <p className="text-sm text-muted">Every active participant has opened the contest.</p>;
  }

  return (
    <>
      <p className="text-sm text-muted">
        {notArrived.length === 1 ? "1 participant hasn't" : `${notArrived.length} participants haven't`} opened a problem since the contest started. A team
        counts as arrived when any member opens one.
      </p>
      <ul className="mt-3 divide-y divide-rule">
        {notArrived.map((participant) => (
          <li key={participant.registrationId} className="py-2">
            <span className="font-medium">{participant.name}</span>
            {participant.members.length > 0 && <span className="ml-2 text-sm text-muted">{participant.members.join(", ")}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function HealthNotices({ data, serverNow, contestId }: { data: LiveOperations; serverNow: number; contestId: string }) {
  if (data.phase !== "Running" && data.phase !== "Ended") {
    return null;
  }

  const waitingFor = data.queue.oldestWaitingAt ? serverNow - Date.parse(data.queue.oldestWaitingAt) : 0;
  const notices: ReactNode[] = [];
  if (data.queue.failed > 0) {
    notices.push(
      <>
        {data.queue.failed === 1 ? "1 submission failed to judge." : `${data.queue.failed} submissions failed to judge.`}{" "}
        <Link to={`/organizer/contests/${contestId}/submissions`} className="font-medium underline">
          Review and retry
        </Link>
      </>,
    );
  }

  if (waitingFor > slowJudgingMs) {
    notices.push(`Judging is slow: the oldest waiting submission has waited ${waited(waitingFor)}.`);
  }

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

function ClockPanel({ data, serverNow }: { data: LiveOperations; serverNow: number }) {
  const starts = Date.parse(data.startsAt);
  const ends = Date.parse(data.endsAt);
  const freeze = data.freezeAt ? Date.parse(data.freezeAt) : null;
  const running = data.phase === "Running";
  const heading = data.phase === "Published" ? "Starts in" : running ? "Time remaining" : "Contest over";
  const remaining = data.phase === "Published" ? starts - serverNow : running ? ends - serverNow : 0;
  const progress = Math.min(1, Math.max(0, (serverNow - starts) / (ends - starts)));

  return (
    <Panel title="Contest clock">
      <Countdown ms={remaining} label={heading} size="lg" live={running} />
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-ground" role="progressbar" aria-label="Contest progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <div className="h-full rounded-full bg-action" style={{ width: `${progress * 100}%` }} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-muted">Elapsed</dt>
        <dd>{formatCountdown(Math.min(serverNow, ends) - starts)}</dd>
        <dt className="text-muted">Ends</dt>
        <dd>{formatDateTime(data.endsAt)}</dd>
        <dt className="text-muted">Public board</dt>
        <dd>
          {data.isPublicBoardFrozen
            ? `Frozen since ${formatDateTime(data.freezeAt!)}`
            : freeze
              ? `Freezes ${formatDateTime(data.freezeAt!)} (in ${formatCountdown(freeze - serverNow)})`
              : "Never freezes"}
        </dd>
      </dl>
      <dl className="mt-4 grid grid-cols-3 gap-4 border-t border-rule pt-4">
        <Stat label="Registered" value={data.participants.registered} />
        <Stat label="Submitted at least once" value={data.participants.active} />
        <Stat label="Disqualified" value={data.participants.disqualified} />
      </dl>
    </Panel>
  );
}

function QueuePanel({ data, serverNow, contestId }: { data: LiveOperations; serverNow: number; contestId: string }) {
  const { queue } = data;
  return (
    <Panel title="Judging queue">
      <dl className="grid grid-cols-3 gap-4 sm:grid-cols-6">
        <Stat label="Pending" value={queue.pending} />
        <Stat label="Processing" value={queue.processing} />
        <Stat label="Awaiting remote" value={queue.awaitingRemoteVerdict} />
        <Stat label="Failed" value={queue.failed} tone="danger" />
        <Stat label="Judged" value={queue.completed} />
        <Stat label="Cancelled" value={queue.cancelled} />
      </dl>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-rule pt-4 text-sm tabular-nums">
        <dt className="text-muted">Oldest waiting</dt>
        <dd>{queue.oldestWaitingAt ? `${waited(serverNow - Date.parse(queue.oldestWaitingAt))} (received ${formatDateTime(queue.oldestWaitingAt)})` : "Nothing waiting"}</dd>
        <dt className="text-muted">Last verdict</dt>
        <dd>{queue.lastJudgedAt ? formatDateTime(queue.lastJudgedAt) : "No verdicts yet"}</dd>
      </dl>
      <Link to={`/organizer/contests/${contestId}/submissions`} className="mt-4 inline-block text-sm font-medium text-action hover:text-action-strong">
        Review submissions
      </Link>
    </Panel>
  );
}

function ProblemTable({ data }: { data: LiveOperations }) {
  if (data.problems.length === 0) {
    return <p className="text-sm text-muted">This contest has no judged problems.</p>;
  }

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm tabular-nums">
        <caption className="sr-only">Problem statistics</caption>
        <thead>
          <tr className="table-head border-b border-rule">
            <th scope="col" className="py-2 pr-4 font-medium">Problem</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Attempts</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Accepted</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Solved by</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Acceptance</th>
            <th scope="col" className="py-2 pl-4 font-medium">First solve</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {data.problems.map((problem) => (
            <tr key={problem.id}>
              <th scope="row" className="py-2.5 pr-4 text-left font-medium">
                <span className="flex items-center gap-2">
                  <ProblemBalloon label={problem.label} />
                  {problem.title}
                </span>
              </th>
              <td className="px-4 py-2.5 text-right">{problem.attempts}</td>
              <td className="px-4 py-2.5 text-right">{problem.accepted}</td>
              <td className="px-4 py-2.5 text-right">{problem.solvedBy}</td>
              <td className="px-4 py-2.5 text-right">{problem.judged === 0 ? "–" : `${Math.round((problem.accepted / problem.judged) * 100)}%`}</td>
              <td className="py-2.5 pl-4">
                {problem.firstSolve ? (
                  <>
                    {problem.firstSolve.name} <span className="text-muted">at minute {problem.firstSolve.minute}</span>
                  </>
                ) : (
                  <span className="text-muted">Not solved yet</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
