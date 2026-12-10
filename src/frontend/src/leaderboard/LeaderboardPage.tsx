import { apiRequest } from "../api/client";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { RankBadge } from "../scoreboard/RankBadge";

export interface LeaderboardRow {
  rank: number;
  name: string;
  contests: number;
  solvedCount: number;
  totalPenalty: number;
  isMine: boolean;
}

export interface Leaderboard {
  finalizedContests: number;
  rows: LeaderboardRow[];
}

export const leaderboardApi = {
  get: () => apiRequest<Leaderboard>("GET", "/api/leaderboard"),
};

export function LeaderboardPage() {
  const { state, reload } = useApiData(() => leaderboardApi.get(), []);

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Club leaderboard</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Students ranked by problems solved across every contest with published final standings, then by lower total penalty. A team's result
        counts for each of its members.
      </p>
      {state.status === "loading" && <LoadingState label="Loading the leaderboard" />}
      {state.status === "error" && (
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && state.data.rows.length === 0 && (
        <p className="mt-6 rounded-md border border-dashed border-rule-strong px-4 py-8 text-center text-muted">
          The leaderboard fills in once a contest's final standings are published.
        </p>
      )}
      {state.status === "ready" && state.data.rows.length > 0 && <Standings leaderboard={state.data} />}
    </section>
  );
}

function Standings({ leaderboard }: { leaderboard: Leaderboard }) {
  const { rows, finalizedContests } = leaderboard;
  const mine = rows.find((row) => row.isMine);

  return (
    <>
      <p className="mt-6 text-sm text-ink-soft tabular-nums">
        {finalizedContests === 1 ? "Based on 1 contest" : `Based on ${finalizedContests} contests`}
        <span aria-hidden="true" className="px-2 text-muted">·</span>
        {rows.length === 1 ? "1 student" : `${rows.length} students`}
        {mine && (
          <>
            <span aria-hidden="true" className="px-2 text-muted">·</span>
            You're{" "}
            <a href="#my-row" className="font-semibold text-action hover:text-action-strong">
              #{mine.rank}
            </a>
          </>
        )}
      </p>
      <div className="mt-3 overflow-x-auto rounded-lg border border-rule">
        <table className="w-full text-left text-sm tabular-nums sm:text-base">
          <caption className="sr-only">Club leaderboard</caption>
          <thead className="border-b border-rule bg-surface-2 text-xs text-muted sm:text-sm">
            <tr>
              <th scope="col" className="w-14 px-2 py-2 text-right font-semibold sm:w-24 sm:px-5 sm:py-2.5">
                Rank
              </th>
              <th scope="col" className="px-2 py-2 font-semibold sm:px-5 sm:py-2.5">
                Student
              </th>
              <th scope="col" className="w-16 px-2 py-2 text-right font-semibold sm:w-32 sm:px-5 sm:py-2.5">
                Solved
              </th>
              <th scope="col" className="w-20 px-2 py-2 text-right font-semibold sm:w-32 sm:px-5 sm:py-2.5">
                Penalty
              </th>
              <th scope="col" className="hidden w-32 px-5 py-2.5 text-right font-semibold sm:table-cell">
                Contests
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={`${row.rank}-${row.name}-${index}`}
                id={row.isMine ? "my-row" : undefined}
                className={`scroll-mt-24 border-b border-rule last:border-b-0 ${row.isMine ? "bg-action-soft" : index % 2 === 1 ? "bg-surface-2" : "bg-surface"}`}
              >
                <td className="px-2 py-2 text-right sm:px-5 sm:py-2.5">
                  <RankBadge rank={row.rank} medal />
                </td>
                <th scope="row" className={`px-2 py-2 font-medium whitespace-nowrap sm:px-5 sm:py-2.5 ${row.isMine ? "text-action" : ""}`}>
                  {row.name}
                  {row.isMine && <span className="ml-2 text-sm font-medium">You</span>}
                </th>
                <td className="px-2 py-2 text-right font-semibold sm:px-5 sm:py-2.5">{row.solvedCount}</td>
                <td className="px-2 py-2 text-right text-ink-soft sm:px-5 sm:py-2.5">{row.totalPenalty}</td>
                <td className="hidden px-5 py-2.5 text-right text-muted sm:table-cell">{row.contests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
