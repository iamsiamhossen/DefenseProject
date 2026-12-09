import { Check, ChevronRight, Clock, MemoryStick, UsersRound } from "lucide-react";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Pill } from "../components/Pill";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { formatDateTime } from "../contests/contestFormat";
import type { ContestDetails } from "../contests/contestsApi";
import { contestProblemsApi } from "./contestProblemsApi";
import { progressLabel, useProblemProgress, type ProblemProgress } from "./problemProgress";
import { formatMemoryLimit, formatTimeLimit } from "./problemsApi";
import { useProblemSolveStats } from "./useProblemSolveStats";

export function ContestProblemsSection({ contest }: { contest: ContestDetails }) {
  return (
    <section aria-labelledby="contest-problems-heading" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="contest-problems-heading" className="text-base font-semibold">
          Problems
        </h2>
        {contest.phase !== "Published" && (
          <Link to={`/contests/${contest.id}/submissions`} className="text-sm font-medium text-action hover:text-action-strong">
            View submissions
          </Link>
        )}
      </div>
      {contest.phase === "Finalized" && (
        <p className="mt-1 max-w-prose text-sm text-muted">
          The final standings are published, so these problems are open for practice. Practice submissions are judged but never change the results.
        </p>
      )}
      {contest.phase === "Published" ? (
        <p className="mt-3 rounded-lg border border-dashed border-rule-strong px-4 py-6 text-center text-sm text-muted">
          Problems appear here when the contest starts on {formatDateTime(contest.startsAt)}.
        </p>
      ) : (
        <ProblemList contestId={contest.id} />
      )}
    </section>
  );
}

function ProblemList({ contestId }: { contestId: string }) {
  const { state, reload } = useApiData(() => contestProblemsApi.list(contestId), [contestId]);
  const progress = useProblemProgress(contestId);
  const stats = useProblemSolveStats(contestId);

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
    return <p className="mt-3 rounded-lg border border-dashed border-rule-strong px-4 py-6 text-center text-sm text-muted">No problems are available here yet.</p>;
  }

  const solved = state.data.filter((problem) => progress.get(problem.id)?.solved).length;

  return (
    <div className="relative mt-3 overflow-hidden card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule px-4 py-3">
        <p className="text-sm tabular-nums">
          You've solved <span className="font-semibold">{solved}</span> of {state.data.length}
        </p>
        <div aria-hidden="true" className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full bg-success-fill transition-[width] duration-500" style={{ width: `${(solved / state.data.length) * 100}%` }} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums" aria-label="Contest problems">
          <thead>
            <tr className="table-head border-b border-rule">
              <th scope="col" className="px-4 py-2.5 font-medium">Problem</th>
              <th scope="col" className="hidden px-4 py-2.5 text-right font-medium md:table-cell">Solved / tries</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Your status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {state.data.map((problem) => {
              const mine = progress.get(problem.id);
              const stat = stats?.get(problem.id);
              return (
                <tr key={problem.id} className={`group hover:bg-surface-2 ${mine?.solved ? "shadow-[inset_3px_0_0_var(--color-success-fill)]" : ""}`}>
                  <td className="px-4 py-3.5">
                    <Link to={`/contests/${contestId}/problems/${problem.id}`} className="flex items-center gap-3.5">
                      <span className="scale-125">
                        <ProblemBalloon label={problem.label} />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink group-hover:text-action">{problem.title}</span>
                        <span className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted">
                          <span className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-1.5 py-0.5">
                            <Clock aria-hidden="true" className="size-3" />
                            {formatTimeLimit(problem.timeLimitMs)}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-1.5 py-0.5">
                            <MemoryStick aria-hidden="true" className="size-3" />
                            {formatMemoryLimit(problem.memoryLimitKb)}
                          </span>
                          {stat && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-surface-3 px-1.5 py-0.5 md:hidden">
                              <UsersRound aria-hidden="true" className="size-3" />
                              {stat.solved} solved
                            </span>
                          )}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
                    </Link>
                  </td>
                  <td className="hidden px-4 py-3.5 text-right whitespace-nowrap md:table-cell">
                    {stat ? (
                      <>
                        <span className="font-semibold text-ink">{stat.solved}</span>
                        <span className="text-muted"> / {stat.tries}</span>
                      </>
                    ) : (
                      <span className="text-muted">–</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <StatusPill progress={mine} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusPill({ progress }: { progress: ProblemProgress | undefined }) {
  const label = progressLabel(progress);
  if (progress?.solved) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-fill px-2.5 py-0.5 text-xs font-semibold text-white">
        <Check aria-hidden="true" className="size-3.5" />
        {label}
      </span>
    );
  }

  return progress ? <Pill tone="danger">{label}</Pill> : <span className="text-xs text-muted">{label}</span>;
}
