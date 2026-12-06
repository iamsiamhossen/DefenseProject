import { contestEntryPath } from "../contests/ContestArenaHeader";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { formatDateTime } from "../contests/contestFormat";
import { historyApi, type ContestHistoryItem } from "./historyApi";

const statusLabels: Record<ContestHistoryItem["phase"], string> = {
  Draft: "Draft",
  Published: "Upcoming",
  Running: "Running",
  Ended: "Ended, results pending",
  Finalized: "Results published",
};

export function ContestHistoryPage() {
  const { state, reload } = useApiData(() => historyApi.list(), []);

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">My contests</h1>
      <p className="mt-2 max-w-2xl text-muted">Every contest you registered for, on your own or with a team, and your final result once it's published.</p>
      {state.status === "loading" && <LoadingState label="Loading your contests" />}
      {state.status === "error" && (
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && state.data.length === 0 && (
        <div className="mt-6">
          <p className="text-muted">You haven't registered for any contests yet.</p>
          <ButtonLink to="/contests" variant="secondary" className="mt-4">
            Browse contests
          </ButtonLink>
        </div>
      )}
      {state.status === "ready" && state.data.length > 0 && <HistoryTable items={state.data} />}
    </section>
  );
}

function HistoryTable({ items }: { items: ContestHistoryItem[] }) {
  return (
    <div className="mt-6 relative overflow-x-auto card">
      <table className="w-full min-w-[44rem] text-left">
        <caption className="sr-only">Contests you joined</caption>
        <thead className="table-head border-b border-rule">
          <tr>
            <th scope="col" className="px-4 py-2 font-semibold">Contest</th>
            <th scope="col" className="px-4 py-2 font-semibold">Result</th>
            <th scope="col" className="px-4 py-2 font-semibold">Took part as</th>
            <th scope="col" className="px-4 py-2 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {items.map((item) => {
            const started = item.status !== "Withdrawn" && (item.phase === "Running" || item.phase === "Ended" || item.phase === "Finalized");
            return (
              <tr key={item.contestId} className="align-top">
                <td className="px-4 py-3">
                  <Link to={contestEntryPath({ id: item.contestId, phase: item.phase })} className="font-semibold text-action hover:text-action-strong">
                    {item.title}
                  </Link>
                  <span className="block text-sm text-muted tabular-nums">{formatDateTime(item.startsAt)}</span>
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {item.status === "Withdrawn" && <span className="font-semibold">Withdrawn by the organizers</span>}
                  {item.status === "Disqualified" && !item.result && <span className="font-semibold">Disqualified</span>}
                  {item.result && (
                    <>
                      <span className="font-semibold">
                        {item.result.rank === null ? "Disqualified, unranked" : `Rank ${item.result.rank} of ${item.result.participants}`}
                      </span>
                      <span className="block text-sm text-muted">
                        {item.result.solvedCount === 1 ? "1 problem solved" : `${item.result.solvedCount} problems solved`}, penalty{" "}
                        {item.result.totalPenalty}
                      </span>
                    </>
                  )}
                  {started && (
                    <span className="mt-1 flex flex-wrap gap-x-4 text-sm">
                      <Link to={`/contests/${item.contestId}/scoreboard`} className="text-action hover:text-action-strong">
                        {item.phase === "Finalized" ? "Final standings" : "Scoreboard"}
                      </Link>
                      <Link to={`/contests/${item.contestId}/submissions`} className="text-action hover:text-action-strong">
                        Submissions
                      </Link>
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {item.team ? (
                    <>
                      <span className="font-semibold">{item.team.name}</span>
                      <span className="block text-sm text-muted">{item.team.members.join(", ")}</span>
                    </>
                  ) : (
                    "Individual"
                  )}
                </td>
                <td className="px-4 py-3">{statusLabels[item.phase]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
