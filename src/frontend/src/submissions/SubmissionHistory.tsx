import { useEffect } from "react";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { formatReceivedAt, formatUsage } from "./submissionFormat";
import { SubmissionResult } from "./SubmissionResult";
import { isAwaitingResult, submissionsApi } from "./submissionsApi";
import { practiceTag } from "../practice/practiceApi";

export const historyRefreshMs = 10_000;

interface SubmissionHistoryProps {
  contestId: string;
  problemId?: string;
  refreshKey?: number;
  team?: boolean;
}

export function SubmissionHistory({ contestId, problemId, refreshKey = 0, team = false }: SubmissionHistoryProps) {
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
    return <p className="mt-3 rounded-lg empty-state px-4 py-6 text-center text-sm text-muted">{problemId ? "No submissions for this problem yet." : "No submissions yet."}</p>;
  }

  return (
    <div className="mt-3 relative overflow-x-auto card">
      <table className="w-full text-left tabular-nums sm:min-w-[30rem]">
        <caption className="sr-only">{problemId ? "Submissions for this problem" : "Submissions"}</caption>
        <thead className="table-head border-b border-rule">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-medium">Received</th>
            <th scope="col" className="px-4 py-2.5 font-medium">Result</th>
            {!problemId && <th scope="col" className="px-4 py-2.5 font-medium">Problem</th>}
            <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Language</th>
            {team && <th scope="col" className="px-4 py-2.5 font-medium">Submitted by</th>}
            <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Time, memory</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {state.data.map((submission) => (
            <tr key={submission.id}>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <Link to={`/contests/${contestId}/submissions/${submission.id}`} className="text-action hover:text-action-strong">
                  {formatReceivedAt(submission.receivedAt)}
                </Link>
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <SubmissionResult submission={submission} />
                {submission.isPractice && <span className="ml-2 text-xs text-muted">{practiceTag(contestId)}</span>}
              </td>
              {!problemId && (
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2">
                    <ProblemBalloon label={submission.problemLabel} />
                    {submission.problemTitle}
                  </span>
                </td>
              )}
              <td className="hidden px-4 py-2.5 whitespace-nowrap sm:table-cell">{submission.languageName}</td>
              {team && <td className="px-4 py-2.5 whitespace-nowrap">{submission.submittedBy}</td>}
              <td className="hidden px-4 py-2.5 whitespace-nowrap text-muted sm:table-cell">{formatUsage(submission.executionTimeMs, submission.memoryKb)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
