import { useEffect } from "react";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { formatReceivedAt, formatUsage } from "./submissionFormat";
import { SubmissionResult } from "./SubmissionResult";
import { isAwaitingResult, submissionsApi } from "./submissionsApi";

export const historyRefreshMs = 10_000;

interface SubmissionHistoryProps {
  contestId: string;
  problemId?: string;
  refreshKey?: number;
}

export function SubmissionHistory({ contestId, problemId, refreshKey = 0 }: SubmissionHistoryProps) {
  const { state, reload, replace } = useApiData(() => submissionsApi.list(contestId, problemId), [contestId, problemId]);
  const awaiting = state.status === "ready" && state.data.some(isAwaitingResult);

  useEffect(() => {
    if (refreshKey > 0) {
      submissionsApi.list(contestId, problemId).then(replace, () => undefined);
    }
  }, [contestId, problemId, refreshKey, replace]);

  useEffect(() => {
    if (!awaiting) {
      return;
    }

    const timer = setInterval(() => submissionsApi.list(contestId, problemId).then(replace, () => undefined), historyRefreshMs);
    return () => clearInterval(timer);
  }, [awaiting, contestId, problemId, replace]);

  if (state.status === "loading") {
    return <LoadingState label="Loading submissions" />;
  }

  if (state.status === "error") {
    return (
      <div className="mt-3">
        <LoadFailure error={state.error} onRetry={reload} />
      </div>
    );
  }

  if (state.data.length === 0) {
    return <p className="mt-3 text-muted">{problemId ? "No submissions for this problem yet." : "No submissions yet."}</p>;
  }

  return (
    <div className="mt-3 overflow-x-auto rounded-md border border-rule bg-surface">
      <table className="w-full min-w-[40rem] text-left tabular-nums">
        <caption className="sr-only">{problemId ? "Submissions for this problem" : "Submissions"}</caption>
        <thead className="border-b border-rule text-sm text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-semibold">Received</th>
            <th scope="col" className="px-4 py-2 font-semibold">Result</th>
            {!problemId && <th scope="col" className="px-4 py-2 font-semibold">Problem</th>}
            <th scope="col" className="px-4 py-2 font-semibold">Language</th>
            <th scope="col" className="px-4 py-2 font-semibold">Submitted by</th>
            <th scope="col" className="px-4 py-2 font-semibold">Time, memory</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {state.data.map((submission) => (
            <tr key={submission.id}>
              <td className="px-4 py-3 whitespace-nowrap">
                <Link to={`/contests/${contestId}/submissions/${submission.id}`} className="text-action hover:text-action-strong">
                  {formatReceivedAt(submission.receivedAt)}
                </Link>
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <SubmissionResult submission={submission} />
              </td>
              {!problemId && (
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2">
                    <ProblemBalloon label={submission.problemLabel} />
                    {submission.problemTitle}
                  </span>
                </td>
              )}
              <td className="px-4 py-3 whitespace-nowrap">{submission.languageName}</td>
              <td className="px-4 py-3">{submission.submittedBy}</td>
              <td className="px-4 py-3 whitespace-nowrap text-muted">{formatUsage(submission.executionTimeMs, submission.memoryKb)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
