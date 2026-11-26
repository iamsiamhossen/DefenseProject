import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { formatDateTime } from "../contests/contestFormat";
import type { ContestDetails } from "../contests/contestsApi";
import { contestProblemsApi } from "./contestProblemsApi";
import { formatLimits } from "./problemsApi";

export function ContestProblemsSection({ contest }: { contest: ContestDetails }) {
  return (
    <section aria-labelledby="contest-problems-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="contest-problems-heading" className="text-xl font-bold">
        Problems
      </h2>
      {contest.phase === "Published" ? (
        <p className="mt-3 text-muted">Problems appear here when the contest starts on {formatDateTime(contest.startsAt)}.</p>
      ) : (
        <ProblemList contestId={contest.id} />
      )}
    </section>
  );
}

function ProblemList({ contestId }: { contestId: string }) {
  const { state, reload } = useApiData(() => contestProblemsApi.list(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading problems" />;
  }

  if (state.status === "error") {
    return (
      <div className="mt-3">
        <LoadFailure error={state.error} onRetry={reload} />
      </div>
    );
  }

  if (state.data.length === 0) {
    return <p className="mt-3 text-muted">No problems are available here yet.</p>;
  }

  return (
    <>
      <ul className="mt-3 divide-y divide-rule rounded-md border border-rule bg-surface" aria-label="Contest problems">
        {state.data.map((problem) => (
          <li key={problem.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <ProblemBalloon label={problem.label} />
            <Link to={`/contests/${contestId}/problems/${problem.id}`} className="font-semibold text-action hover:text-action-strong">
              {problem.title}
            </Link>
            <span className="ml-auto text-sm text-muted tabular-nums">{formatLimits(problem)}</span>
          </li>
        ))}
      </ul>
      <Link to={`/contests/${contestId}/submissions`} className="mt-3 inline-block text-action hover:text-action-strong">
        View submissions
      </Link>
    </>
  );
}
