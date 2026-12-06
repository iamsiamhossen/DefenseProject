import { ArrowRight, Dumbbell, History, Settings2, Trophy } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { ButtonLink } from "../components/Button";
import { contestEntryPath } from "../contests/ContestArenaHeader";
import { useNow } from "../contests/ContestClock";
import { formatDateTime, formatDuration, modeLabels } from "../contests/contestFormat";
import type { ContestListItem } from "../contests/contestsApi";
import { PhasePill } from "../contests/PhasePill";
import type { Leaderboard } from "../leaderboard/LeaderboardPage";

const boardSize = 5;

export function featuredContest(contests: ContestListItem[], now: number): ContestListItem | null {
  const running = contests.filter((c) => c.phase === "Running").sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));
  const upcoming = contests
    .filter((c) => c.phase === "Published" && Date.parse(c.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return running[0] ?? upcoming[0] ?? null;
}

function clockParts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const pad = (value: number) => String(value).padStart(2, "0");
  const units = [
    { value: Math.floor((total % 86_400) / 3600), unit: "hour" },
    { value: Math.floor((total % 3600) / 60), unit: "minute" },
    { value: total % 60, unit: "second" },
  ];
  return { days, units: units.map((u) => ({ ...u, text: pad(u.value) })) };
}

export function HomeHero({ contests, board }: { contests: ContestListItem[] | null; board: Leaderboard | null }) {
  return (
    <section aria-labelledby="hero-heading" className="grid gap-x-10 gap-y-8 border-b border-rule pb-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <h1 id="hero-heading" className="display max-w-2xl text-3xl leading-tight text-balance sm:text-4xl">
          Contests, practice and standings for KYAU programmers
        </h1>
        <p className="mt-3 max-w-xl text-muted">
          Compete alone or in a team of up to three, write and submit solutions in the browser, and watch the standings move.
        </p>
        <HeroActions />
        <NextContest contests={contests} />
      </div>
      <ClubBoard board={board} />
    </section>
  );
}

function NextContest({ contests }: { contests: ContestListItem[] | null }) {
  const now = useNow();

  if (contests === null) {
    return null;
  }

  const contest = featuredContest(contests, now);
  if (!contest) {
    return (
      <div className="mt-8 rounded-xl border border-dashed border-rule-strong px-5 py-6">
        <h2 className="font-semibold">No contest is scheduled right now</h2>
        <p className="mt-1 text-sm text-muted">
          New contests are announced in{" "}
          <Link to="/notices" className="font-medium text-action hover:text-action-strong">
            Notices
          </Link>
          . Until then, solve problems from past contests.
        </p>
        <ButtonLink to="/practice" variant="secondary" className="mt-4">
          <Dumbbell aria-hidden="true" />
          Go to practice
        </ButtonLink>
      </div>
    );
  }

  const running = contest.phase === "Running";
  const target = Date.parse(running ? contest.endsAt : contest.startsAt);
  const { days, units } = clockParts(target - now);
  const minutes = Math.round((Date.parse(contest.endsAt) - Date.parse(contest.startsAt)) / 60_000);
  const label = running ? "Ends in" : "Starts in";
  const spoken = `${label} ${[{ value: days, unit: "day" }, ...units].filter((u, index) => index > 0 || u.value > 0).map((u) => `${u.value} ${u.unit}${u.value === 1 ? "" : "s"}`).join(", ")}`;

  return (
    <section aria-labelledby="next-contest-heading" className="mt-8 rounded-xl border border-rule bg-surface px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-muted">{running ? "Running now" : "Next contest"}</p>
        <PhasePill phase={contest.phase} />
      </div>
      <h2 id="next-contest-heading" className="mt-1 text-xl font-bold tracking-tight">
        <Link to={contestEntryPath(contest)} className="hover:text-action">
          {contest.title}
        </Link>
      </h2>
      <p className="mt-1 text-sm text-muted tabular-nums">
        {modeLabels[contest.mode]}, {contest.problemCount} {contest.problemCount === 1 ? "problem" : "problems"}, {formatDuration(minutes)}. Starts{" "}
        {formatDateTime(contest.startsAt)}.
      </p>

      <div role="timer" aria-label={spoken} className="mt-5 flex flex-wrap items-end gap-x-5 gap-y-2">
        <span className="pb-2 text-sm font-semibold text-muted">{label}</span>
        <span aria-hidden="true" className="display flex items-baseline gap-1 text-5xl leading-none sm:text-6xl">
          {days > 0 && (
            <>
              <span>{days}</span>
              <span className="mr-2 text-xl font-semibold text-muted">d</span>
            </>
          )}
          {units.map((u, index) => (
            <span key={u.unit} className="flex items-baseline">
              {index > 0 && <span className="px-1 font-light text-muted/60">:</span>}
              <span className={running && u.unit === "second" ? "text-success" : undefined}>{u.text}</span>
            </span>
          ))}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <ButtonLink to={contestEntryPath(contest)}>
          {running ? "Open problems" : "Contest details"}
          <ArrowRight aria-hidden="true" />
        </ButtonLink>
        <ButtonLink to="/contests" variant="secondary">
          <Trophy aria-hidden="true" />
          All contests
        </ButtonLink>
      </div>
    </section>
  );
}

const medals: Record<number, { stripe: string; text: string; label: string }> = {
  1: { stripe: "bg-amber-400", text: "text-amber-300", label: "Gold" },
  2: { stripe: "bg-slate-300", text: "text-slate-200", label: "Silver" },
  3: { stripe: "bg-amber-600", text: "text-amber-500", label: "Bronze" },
};

function ClubBoard({ board }: { board: Leaderboard | null }) {
  const rows = board?.rows.slice(0, boardSize) ?? [];
  const best = Math.max(1, ...rows.map((row) => row.solvedCount));

  return (
    <section aria-labelledby="club-board-heading" className="min-w-0 self-start overflow-hidden rounded-xl border border-code-rule bg-code text-code-ink">
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 id="club-board-heading" className="display text-lg text-white">
            Club standings
          </h2>
          {board !== null && board.rows.length > 0 && (
            <p className="mt-0.5 text-xs text-code-ink/60">
              Final results from {board.finalizedContests} {board.finalizedContests === 1 ? "contest" : "contests"}
            </p>
          )}
        </div>
        <Link to="/leaderboard" className="mt-0.5 text-sm font-medium text-code-action hover:underline">
          Full leaderboard
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-code-rule px-5 py-8 text-sm text-code-ink/75">Standings appear once a contest publishes its final results.</p>
      ) : (
        <>
          <table aria-labelledby="club-board-heading" className="w-full border-t border-code-rule text-left">
            <thead className="text-xs font-semibold text-code-ink/55">
              <tr>
                <th scope="col" className="py-2 pr-4 pl-5 font-semibold whitespace-nowrap">
                  Rank
                </th>
                <th scope="col" className="w-full py-2 font-semibold">
                  Student
                </th>
                <th scope="col" className="py-2 pr-6 font-semibold">
                  Solved
                </th>
                <th scope="col" className="py-2 pr-5 text-right font-semibold">
                  Penalty
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const medal = medals[row.rank];
                return (
                  <tr key={`${row.rank}-${row.name}`} className={`border-t border-code-rule ${row.rank === 1 ? "bg-white/[0.04]" : ""}`}>
                    <td className="relative py-3 pr-4 pl-5 whitespace-nowrap">
                      {medal && <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${medal.stripe}`} />}
                      <span className={`display text-xl ${medal ? medal.text : "text-code-ink/45"}`}>{row.rank}</span>
                      {medal && <span className="sr-only">, {medal.label}</span>}
                    </td>
                    <th scope="row" className="max-w-0 py-3 pr-3 font-normal">
                      <span className="block truncate font-semibold text-white">{row.name}</span>
                      <span className="block text-xs text-code-ink/55">
                        {row.contests} {row.contests === 1 ? "contest" : "contests"}
                      </span>
                    </th>
                    <td className="py-3 pr-6">
                      <span className="display block text-2xl leading-none text-white">{row.solvedCount}</span>
                      <span aria-hidden="true" className="mt-1.5 block h-1 w-16 overflow-hidden rounded-full bg-white/10">
                        <span className="block h-full rounded-full bg-code-action" style={{ width: `${(row.solvedCount / best) * 100}%` }} />
                      </span>
                    </td>
                    <td className="py-3 pr-5 text-right text-sm text-code-ink/70 tabular-nums">{row.totalPenalty}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-code-rule px-5 py-2.5 text-xs text-code-ink/55">Ranked by problems solved, then lower penalty.</p>
        </>
      )}
    </section>
  );
}

function HeroActions() {
  const { state } = useAuth();

  if (state.status === "loading" || state.status === "unavailable") {
    return null;
  }

  if (state.status === "anonymous") {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <ButtonLink to="/register" variant="secondary">
          Create student account
        </ButtonLink>
        <span className="text-muted">
          Already a member?{" "}
          <Link to="/sign-in" className="font-medium text-action hover:text-action-strong">
            Sign in
          </Link>
        </span>
      </div>
    );
  }

  const organizer = state.user.roles.includes("Organizer");
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <p className="w-full text-sm text-muted">
        Welcome back, <span className="font-medium text-ink">{state.user.fullName}</span>.
      </p>
      {organizer ? (
        <ButtonLink to="/organizer/contests" variant="secondary">
          <Settings2 aria-hidden="true" />
          Open contest management
        </ButtonLink>
      ) : (
        <>
          <ButtonLink to="/practice" variant="secondary">
            <Dumbbell aria-hidden="true" />
            Start practising
          </ButtonLink>
          <ButtonLink to="/my-contests" variant="secondary">
            <History aria-hidden="true" />
            See your contests
          </ButtonLink>
        </>
      )}
    </div>
  );
}
