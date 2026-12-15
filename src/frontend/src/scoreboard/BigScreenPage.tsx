import { Maximize } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { formatCountdown } from "../components/Countdown";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { Wordmark } from "../components/Logo";
import { useNow } from "../contests/ContestClock";
import { formatDateTime } from "../contests/contestFormat";
import { contestsApi, type ContestDetails } from "../contests/contestsApi";
import { useVisibleRefresh } from "../organizer/opsPanels";
import { isLive, scoreboardApi, scoreboardRefreshMs, type Scoreboard } from "./scoreboardApi";
import { ScoreboardTable } from "./ScoreboardTable";

export const scrollPauseMs = 5_000;
export const scrollStepMs = 50;
export const scrollStepPx = 2;
export const reducedMotionPageMs = 15_000;
const controlsHideMs = 3_000;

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
  const ready = state.status === "ready" && state.data.phase !== "Published" && state.data.rows.length > 0;
  useAutoScroll(ready, headerRef);

  return (
    <>
      <header ref={headerRef} className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-b border-rule bg-surface px-8 py-4">
        <div className="flex min-w-0 items-center gap-4">
          <Wordmark className="h-8 w-auto shrink-0" />
          <h1 className="truncate text-2xl font-semibold tracking-tight">{contest.title}</h1>
        </div>
        {state.status === "ready" && <BoardStatus contest={contest} scoreboard={state.data} />}
      </header>
      <div className="px-8 pb-10">
        {state.status === "loading" ? (
          <LoadingState label="Loading scoreboard" />
        ) : state.status === "error" ? (
          <div className="mt-6">
            <LoadFailure error={state.error} onRetry={reload} />
          </div>
        ) : state.data.phase === "Published" ? (
          <p className="mt-10 text-center text-xl text-muted">The scoreboard opens when the contest starts on {formatDateTime(state.data.startsAt)}.</p>
        ) : (
          <ScoreboardTable scoreboard={{ ...state.data, rows: state.data.rows.map((row) => ({ ...row, isMine: false })) }} mode={contest.mode} />
        )}
      </div>
      <FullscreenButton />
    </>
  );
}

function BoardStatus({ contest, scoreboard }: { contest: ContestDetails; scoreboard: Scoreboard }) {
  const now = useNow();
  if (scoreboard.phase === "Finalized") {
    return <p className="text-xl font-semibold">Final standings</p>;
  }

  if (scoreboard.phase === "Ended") {
    return <p className="text-xl font-semibold">Contest over{scoreboard.isPublicBoardFrozen ? " · Frozen until the final standings" : ""}</p>;
  }

  const starts = Date.parse(contest.startsAt);
  const counting = scoreboard.phase === "Published" && now < starts;
  const remaining = counting ? starts - now : Date.parse(contest.endsAt) - now;
  return (
    <div className="flex items-baseline gap-4">
      {scoreboard.isPublicBoardFrozen && <span className="rounded-md bg-verdict-limit/15 px-2 py-0.5 text-lg font-semibold text-verdict-limit">Frozen</span>}
      <p className="flex items-baseline gap-3">
        <span className="text-lg text-muted">{counting ? "Starts in" : "Time left"}</span>
        <span className="font-mono text-3xl font-semibold tabular-nums">{formatCountdown(remaining)}</span>
      </p>
    </div>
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
      className={`fixed right-6 bottom-6 z-30 inline-flex items-center gap-2 rounded-lg border border-rule-strong bg-surface px-3 py-2 text-sm font-medium transition-opacity duration-300 focus-visible:opacity-100 ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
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

function useAutoScroll(active: boolean, headerRef: RefObject<HTMLElement | null>) {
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

        const step = reduce ? window.innerHeight - (headerRef.current?.offsetHeight ?? 0) : scrollStepPx;
        const next = Math.min(max, top + Math.max(1, step));
        window.scrollTo({ top: next });
        if (next >= max - 1) {
          pausedUntil = now + scrollPauseMs;
        }
      },
      reduce ? reducedMotionPageMs : scrollStepMs,
    );
    return () => window.clearInterval(timer);
  }, [active, headerRef]);
}
