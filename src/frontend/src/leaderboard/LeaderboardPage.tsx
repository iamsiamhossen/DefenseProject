import { Medal, Trophy, UsersRound } from "lucide-react";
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

const podiumSize = 3;

export function LeaderboardPage() {
  const { state, reload } = useApiData(() => leaderboardApi.get(), []);

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Club leaderboard</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Students ranked by problems solved across every contest with published final standings, then by lower total penalty. A team's
            result counts for each of its members.
          </p>
        </div>
        {state.status === "ready" && state.data.rows.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm tabular-nums" aria-label="Leaderboard summary">
            <li className="inline-flex items-center gap-1.5 control px-3 py-1.5">
              <Trophy aria-hidden="true" className="size-4 text-muted" />
              {state.data.finalizedContests === 1 ? "Based on 1 contest" : `Based on ${state.data.finalizedContests} contests`}
            </li>
            <li className="inline-flex items-center gap-1.5 control px-3 py-1.5">
              <UsersRound aria-hidden="true" className="size-4 text-muted" />
              {state.data.rows.length === 1 ? "1 student" : `${state.data.rows.length} students`}
            </li>
          </ul>
        )}
      </div>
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
      {state.status === "ready" && state.data.rows.length > 0 && <Board rows={state.data.rows} />}
    </section>
  );
}

function Board({ rows }: { rows: LeaderboardRow[] }) {
  const podium = rows.length >= podiumSize ? rows.slice(0, podiumSize) : [];
  const rest = rows.slice(podium.length);
  const mine = rows.findIndex((row) => row.isMine);

  return (
    <>
      {mine >= podium.length && <YourPosition rows={rows} index={mine} />}
      {podium.length > 0 && <Podium rows={podium} />}
      {rest.length > 0 && <Table rows={rest} best={rows[0]?.solvedCount ?? 0} continues={podium.length > 0} />}
    </>
  );
}

const podiumStyles = [
  { ring: "ring-amber-400/70", medal: "text-amber-500", order: "sm:order-2", lift: "sm:-translate-y-3", label: "1st" },
  { ring: "ring-rule-strong", medal: "text-muted", order: "sm:order-1", lift: "", label: "2nd" },
  { ring: "ring-amber-700/60", medal: "text-amber-700", order: "sm:order-3", lift: "", label: "3rd" },
];

function Podium({ rows }: { rows: LeaderboardRow[] }) {
  return (
    <section aria-labelledby="podium-heading" className="mt-6">
      <h2 id="podium-heading" className="sr-only">
        Top three
      </h2>
      <ol className="grid items-end gap-4 sm:grid-cols-3">
        {rows.map((row, index) => {
          const style = podiumStyles[index]!;
          return (
            <li key={`${row.rank}-${row.name}`} className={`${style.order} ${style.lift}`}>
              <article
                aria-label={`${style.label}: ${row.name}`}
                className={`card px-4 py-4 text-center ring-2 ring-inset sm:px-5 sm:py-5 ${style.ring} ${row.isMine ? "bg-action-soft" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <RankBadge rank={row.rank} />
                  <Medal aria-hidden="true" className={`size-5 ${style.medal}`} />
                </div>
                <Avatar name={row.name} size="lg" />
                <p className="mt-3 truncate font-semibold">
                  {row.name}
                  {row.isMine && <span className="ml-2 text-xs font-medium text-action">You</span>}
                </p>
                <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{row.solvedCount}</p>
                <p className="text-xs text-muted">solved</p>
                <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-rule pt-3 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-muted">Penalty</dt>
                    <dd className="font-medium">{row.totalPenalty}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Contests</dt>
                    <dd className="font-medium">{row.contests}</dd>
                  </div>
                </dl>
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function YourPosition({ rows, index }: { rows: LeaderboardRow[]; index: number }) {
  const mine = rows[index]!;
  const ahead = rows.slice(0, index).reverse().find((row) => row.rank < mine.rank);
  const toPass = !ahead
    ? null
    : ahead.solvedCount > mine.solvedCount
      ? `${ahead.solvedCount - mine.solvedCount} more solved to reach #${ahead.rank}`
      : `${mine.totalPenalty - ahead.totalPenalty} less penalty to reach #${ahead.rank}`;

  return (
    <section aria-label="Your position" className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-action/30 bg-action-soft px-4 py-3 tabular-nums">
      <p className="text-sm">
        You're <span className="text-lg font-semibold">#{mine.rank}</span> of {rows.length}
      </p>
      <p className="text-sm text-ink-soft">
        {mine.solvedCount} solved, penalty {mine.totalPenalty}
      </p>
      {toPass && <p className="text-sm text-ink-soft">{toPass}</p>}
      <a href="#my-row" className="ml-auto text-sm font-medium text-action hover:text-action-strong">
        Show me in the table
      </a>
    </section>
  );
}

function Table({ rows, best, continues }: { rows: LeaderboardRow[]; best: number; continues: boolean }) {
  return (
    <div className="mt-6 overflow-x-auto card">
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">{continues ? "Club leaderboard from rank 4" : "Club leaderboard"}</caption>
        <thead className="table-head border-b border-rule">
          <tr>
            <th scope="col" className="w-12 px-3 py-2 text-right font-semibold sm:w-16 sm:px-4">Rank</th>
            <th scope="col" className="w-full px-4 py-2 font-semibold">Student</th>
            <th scope="col" className="hidden px-4 py-2 text-right font-semibold sm:table-cell">Contests</th>
            <th scope="col" className="px-4 py-2 font-semibold sm:min-w-40">Solved</th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">Penalty</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {rows.map((row, index) => (
            <tr
              key={`${row.rank}-${row.name}-${index}`}
              id={row.isMine ? "my-row" : undefined}
              className={`scroll-mt-24 ${row.isMine ? "bg-action-soft" : "hover:bg-surface-2"}`}
            >
              <td className="px-4 py-2.5 text-right">
                <RankBadge rank={row.rank} medal />
              </td>
              <th scope="row" className="px-4 py-2.5 font-semibold">
                <span className="flex items-center gap-3">
                  <Avatar name={row.name} size="sm" />
                  <span>
                    {row.name}
                    {row.isMine && <span className="ml-2 text-xs font-medium text-action">You</span>}
                  </span>
                </span>
              </th>
              <td className="hidden px-4 py-2.5 text-right text-ink-soft sm:table-cell">{row.contests}</td>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-3">
                  <span className="w-6 text-right font-semibold">{row.solvedCount}</span>
                  <span aria-hidden="true" className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3 sm:block">
                    <span className="block h-full rounded-full bg-action" style={{ width: `${best > 0 ? (row.solvedCount / best) * 100 : 0}%` }} />
                  </span>
                </span>
              </td>
              <td className="px-4 py-2.5 text-right text-muted">{row.totalPenalty}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}

function Avatar({ name, size }: { name: string; size: "sm" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 items-center justify-center rounded-full bg-surface-3 font-semibold text-ink-soft ${
        size === "lg" ? "mx-auto mt-1 flex size-11 text-base sm:mt-2 sm:size-14 sm:text-lg" : "inline-flex size-8 text-xs"
      }`}
    >
      {initials(name)}
    </span>
  );
}
