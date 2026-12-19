import { Maximize } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { formatCountdown } from "../components/Countdown";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { LogoMark, Wordmark } from "../components/Logo";
import { useNow } from "../contests/ContestClock";
import { contestTimeZone, formatDateTime } from "../contests/contestFormat";
import { contestsApi, type ContestDetails } from "../contests/contestsApi";
import { useVisibleRefresh } from "../organizer/opsPanels";
import { isLive, scoreboardApi, scoreboardRefreshMs, type Scoreboard, type ScoreboardRow } from "./scoreboardApi";
import { ScoreboardTable } from "./ScoreboardTable";

export const scrollPauseMs = 5_000;
export const scrollStepMs = 50;
export const scrollStepPx = 2;
export const reducedMotionPageMs = 15_000;
const controlsHideMs = 3_000;
const smallCaps = "text-xs font-semibold tracking-[0.14em] uppercase";

const podiumTitles: Record<number, string> = { 1: "Champion", 2: "Runner-up", 3: "Third" };
const medalText: Record<number, string> = { 1: "text-amber-400", 2: "text-slate-300", 3: "text-amber-600" };

const dhakaParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: contestTimeZone,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function dhakaClock(now: number): { date: string; time: string } {
  const part = (type: Intl.DateTimeFormatPartTypes) => dhakaParts.formatToParts(now).find((p) => p.type === type)?.value ?? "";
  return { date: `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}`, time: `${part("hour")}:${part("minute")} GMT+6` };
}

export function BigScreenPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => contestsApi.get(contestId), [contestId]);
  useProjectorDisplay();

  return (
    <main className="min-h-dvh bg-ground text-ink">
      {contest.state.status === "loading" ? (
        <LoadingState label="Loading contest" />
      ) : contest.state.status === "error" ? (
        <div className="p-8">
          <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />
        </div>
      ) : (
        <Board contest={contest.state.data} />
      )}
    </main>
  );
}

function Board({ contest }: { contest: ContestDetails }) {
  const { state, reload, replace } = useApiData(() => scoreboardApi.get(contest.id), [contest.id]);
  useVisibleRefresh(() => scoreboardApi.get(contest.id).then(replace, () => undefined), scoreboardRefreshMs, state.status === "ready" && isLive(state.data.phase));
  const headerRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const ready = state.status === "ready" && state.data.phase !== "Published" && state.data.rows.length > 0;
  useAutoScroll(ready, headerRef, footerRef);

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-20 flex items-end justify-between gap-10 border-b border-rule bg-ground px-10 pt-6 pb-5 compact:py-3">
        <div className="min-w-0">
          <StatusLine scoreboard={state.status === "ready" ? state.data : null} />
          <h1 className="mt-1.5 line-clamp-2 text-4xl leading-tight font-bold tracking-tight compact:mt-0.5 compact:text-2xl">{contest.title}</h1>
        </div>
        {state.status === "ready" && <BoardClock contest={contest} scoreboard={state.data} />}
      </header>
      <div className="px-10 pb-24">
        {state.status === "loading" ? (
          <LoadingState label="Loading scoreboard" />
        ) : state.status === "error" ? (
          <div className="mt-6">
            <LoadFailure error={state.error} onRetry={reload} />
          </div>
        ) : state.data.phase === "Published" ? (
          <p className="mt-10 text-center text-xl text-muted">The scoreboard opens when the contest starts on {formatDateTime(state.data.startsAt)}.</p>
        ) : (
          <>
            <Podium scoreboard={state.data} />
            <ScoreboardTable scoreboard={{ ...state.data, rows: state.data.rows.map((row) => ({ ...row, isMine: false })) }} mode={contest.mode} goldFirstSolve />
          </>
        )}
      </div>
      <footer ref={footerRef} className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-6 border-t border-rule bg-surface px-10 py-3 compact:py-1.5">
        <p className="text-sm text-muted tabular-nums">{state.status === "ready" ? boardCounts(state.data, contest) : ""}</p>
        <div className="flex items-center gap-6">
          <FullscreenButton />
          <p className="flex items-center gap-3">
            <LogoMark className="size-6" />
            <Wordmark className="text-sm" />
          </p>
        </div>
      </footer>
    </>
  );
}

function boardCounts(scoreboard: Scoreboard, contest: ContestDetails): string {
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const entrants = contest.mode === "Team" ? plural(scoreboard.rows.length, "team", "teams") : plural(scoreboard.rows.length, "participant", "participants");
  return `${entrants} · ${plural(scoreboard.problems.length, "problem", "problems")}`;
}

function StatusLine({ scoreboard }: { scoreboard: Scoreboard | null }) {
  const { date, time } = dhakaClock(useNow());
  const phase =
    scoreboard === null
      ? null
      : scoreboard.phase === "Running"
        ? { text: "Live", tone: "text-success" }
        : scoreboard.phase === "Ended"
          ? { text: "Contest over", tone: "" }
          : scoreboard.phase === "Finalized"
            ? { text: "Final results", tone: "" }
            : { text: "Upcoming", tone: "" };
  const parts = [phase, scoreboard?.isPublicBoardFrozen ? { text: "Frozen", tone: "text-verdict-limit" } : null, { text: date, tone: "" }, { text: time, tone: "tabular-nums" }].filter(
    (part): part is { text: string; tone: string } => part !== null,
  );

  return (
    <p className={`${smallCaps} flex flex-wrap items-center gap-x-2.5 text-muted`}>
      {parts.map((part, index) => (
        <span key={part.text} className="flex items-center gap-x-2.5">
          {index > 0 && <span aria-hidden="true">·</span>}
          <span className={part.tone}>{part.text}</span>
        </span>
      ))}
    </p>
  );
}

function BoardClock({ contest, scoreboard }: { contest: ContestDetails; scoreboard: Scoreboard }) {
  const now = useNow();
  const counting = scoreboard.phase === "Running" || scoreboard.phase === "Published";
  let value: string;
  let label: string;
  if (scoreboard.phase === "Finalized") {
    value = "FINAL";
    label = "Final standings";
  } else if (scoreboard.phase === "Ended") {
    value = "ENDED";
    label = "Waiting for final standings";
  } else {
    const starts = Date.parse(contest.startsAt);
    const beforeStart = scoreboard.phase === "Published" && now < starts;
    value = formatCountdown(beforeStart ? starts - now : Date.parse(contest.endsAt) - now);
    label = beforeStart ? "Starts in" : "Time left";
  }

  return (
    <div className="shrink-0 text-right">
      <p className={`text-5xl leading-none font-bold tabular-nums compact:text-3xl ${counting ? "font-mono" : "tracking-tight"}`}>{value}</p>
      <p className={`${smallCaps} mt-2 text-muted compact:mt-1`}>{label}</p>
    </div>
  );
}

function Podium({ scoreboard }: { scoreboard: Scoreboard }) {
  const leaders = scoreboard.rows.filter((row) => !row.isDisqualified && row.rank !== null && row.rank <= 3 && row.solvedCount > 0);
  if (leaders.length === 0) {
    return null;
  }

  const final = scoreboard.phase === "Finalized";
  return (
    <section aria-label="Top three" className="mt-6 grid grid-cols-3 gap-5 compact:mt-3 compact:gap-4">
      {leaders.map((row, index) => (
        <PodiumCard key={`${row.rank}-${row.displayName}-${index}`} row={row} final={final} />
      ))}
    </section>
  );
}

function PodiumCard({ row, final }: { row: ScoreboardRow; final: boolean }) {
  const rank = row.rank!;
  const place = String(rank).padStart(2, "0");
  return (
    <article className="min-w-0 rounded-xl border border-rule bg-surface px-6 py-5 compact:px-5 compact:py-3">
      <p className={`${smallCaps} tabular-nums ${final ? medalText[rank] : "text-muted"}`}>{final ? `${place} · ${podiumTitles[rank]}` : place}</p>
      <h2 className="mt-2 truncate text-2xl font-bold compact:mt-0.5 compact:text-xl" title={row.displayName}>
        {row.displayName}
      </h2>
      <dl className="mt-4 flex items-baseline gap-10 compact:mt-2 compact:gap-8">
        <div className="compact:flex compact:items-baseline compact:gap-2.5">
          <dt className={`${smallCaps} text-muted`}>Solved</dt>
          <dd className="mt-1 font-mono text-4xl leading-none font-bold tabular-nums compact:mt-0 compact:text-2xl">{row.solvedCount}</dd>
        </div>
        <div className="compact:flex compact:items-baseline compact:gap-2.5">
          <dt className={`${smallCaps} text-muted`}>Penalty</dt>
          <dd className="mt-1 flex h-9 items-end font-mono text-2xl leading-none text-ink-soft tabular-nums compact:mt-0 compact:h-auto compact:text-lg">{row.totalPenalty}</dd>
        </div>
      </dl>
    </article>
  );
}

function FullscreenButton() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let timer = window.setTimeout(() => setVisible(false), controlsHideMs);
    const show = () => {
      setVisible(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(false), controlsHideMs);
    };
    window.addEventListener("mousemove", show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", show);
    };
  }, []);

  if (!document.fullscreenEnabled) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen())}
      className={`inline-flex items-center gap-2 rounded-lg border border-rule-strong bg-surface px-3 py-2 text-sm font-medium transition-opacity duration-300 focus-visible:opacity-100 ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <Maximize aria-hidden="true" className="size-4" />
      Full screen
    </button>
  );
}

function useProjectorDisplay() {
  useEffect(() => {
    const root = document.documentElement;
    const theme = root.dataset.theme;
    const fontSize = root.style.fontSize;
    root.dataset.theme = "dark";
    root.style.fontSize = "clamp(16px, 1.4vw, 32px)";
    return () => {
      root.style.fontSize = fontSize;
      if (theme === undefined) {
        delete root.dataset.theme;
      } else {
        root.dataset.theme = theme;
      }
    };
  }, []);
}

function useAutoScroll(active: boolean, headerRef: RefObject<HTMLElement | null>, footerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!active) {
      return;
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let pausedUntil = Date.now() + scrollPauseMs;
    const timer = window.setInterval(
      () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const now = Date.now();
        if (max <= 0 || now < pausedUntil) {
          return;
        }

        const top = window.scrollY;
        if (top >= max - 1) {
          window.scrollTo({ top: 0 });
          pausedUntil = now + scrollPauseMs;
          return;
        }

        const step = reduce ? window.innerHeight - (headerRef.current?.offsetHeight ?? 0) - (footerRef.current?.offsetHeight ?? 0) : scrollStepPx;
        const next = Math.min(max, top + Math.max(1, step));
        window.scrollTo({ top: next });
        if (next >= max - 1) {
          pausedUntil = now + scrollPauseMs;
        }
      },
      reduce ? reducedMotionPageMs : scrollStepMs,
    );
    return () => window.clearInterval(timer);
  }, [active, headerRef, footerRef]);
}
