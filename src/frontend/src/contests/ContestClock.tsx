import { Timer, UserPlus, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatDateTime } from "./contestFormat";
import type { ContestDetails } from "./contestsApi";

type ClockContest = Pick<ContestDetails, "phase" | "startsAt" | "endsAt" | "freezeAt">;

const elapsedRetryMs = 5_000;

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return days > 0 ? `${days} d ${hours} h ${pad(minutes)} min` : `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

function clockState(contest: ClockContest, now: number) {
  const starts = Date.parse(contest.startsAt);
  const ends = Date.parse(contest.endsAt);
  if (contest.phase === "Published" && now < starts) {
    return { label: "Starts in", remaining: starts - now, target: starts, progress: null };
  }

  if (contest.phase === "Running" || (contest.phase === "Published" && now >= starts)) {
    return { label: "Time remaining", remaining: ends - now, target: ends, progress: Math.min(1, Math.max(0, (now - starts) / (ends - starts))) };
  }

  return null;
}

export function ContestClock({ contest, variant, onElapsed }: { contest: ClockContest; variant: "bar" | "inline"; onElapsed?: () => void }) {
  const now = useNow();
  const state = clockState(contest, now);
  const lastElapsedCall = useRef(0);

  useEffect(() => {
    if (state && state.remaining <= 0 && now - lastElapsedCall.current >= elapsedRetryMs) {
      lastElapsedCall.current = now;
      onElapsed?.();
    }
  }, [state, now, onElapsed]);

  if (!state) {
    return null;
  }

  const frozen = contest.freezeAt !== null && contest.phase === "Running" && now >= Date.parse(contest.freezeAt);
  const countdown = formatCountdown(state.remaining);

  if (variant === "inline") {
    return (
      <span className="inline-flex items-baseline gap-1.5" role="timer" aria-label={`${state.label} ${countdown}`}>
        <span className="text-muted">{state.label}</span>
        <span aria-hidden="true" className="font-mono font-semibold text-ink tabular-nums">
          {countdown}
        </span>
        {frozen && <span className="text-muted">, scoreboard frozen</span>}
      </span>
    );
  }

  return (
    <CountdownCard
      icon={Timer}
      title="Contest"
      label={state.label}
      countdown={countdown}
      progress={state.progress}
      tone="action"
      details={
        <>
          <span>{state.progress === null ? `Starts ${formatDateTime(contest.startsAt)}` : `Ends ${formatDateTime(contest.endsAt)}`}</span>
          {contest.freezeAt && state.progress !== null && (
            <span className={frozen ? "font-medium text-verdict-limit" : undefined}>
              {frozen ? "Scoreboard frozen" : `Scoreboard freezes ${formatDateTime(contest.freezeAt)}`}
            </span>
          )}
        </>
      }
    />
  );
}

type RegistrationContest = Pick<ContestDetails, "phase" | "registrationOpensAt" | "registrationClosesAt">;

function registrationState(contest: RegistrationContest, now: number) {
  if (contest.phase !== "Published") {
    return null;
  }

  const opens = Date.parse(contest.registrationOpensAt);
  const closes = Date.parse(contest.registrationClosesAt);
  if (now < opens) {
    return { label: "Registration opens in", remaining: opens - now, progress: null };
  }

  if (now < closes) {
    return { label: "Registration closes in", remaining: closes - now, progress: closes > opens ? (now - opens) / (closes - opens) : 1 };
  }

  return { label: "Registration closed", remaining: 0, progress: null };
}

export function RegistrationClock({ contest, onChanged }: { contest: RegistrationContest; onChanged?: () => void }) {
  const now = useNow();
  const state = registrationState(contest, now);
  const label = state?.label ?? null;
  const previousLabel = useRef(label);
  const counting = state !== null && state.label !== "Registration closed";

  useEffect(() => {
    if (previousLabel.current !== label) {
      previousLabel.current = label;
      onChanged?.();
    }
  }, [label, onChanged]);

  if (!state) {
    return null;
  }

  return (
    <CountdownCard
      icon={UserPlus}
      title="Registration"
      label={state.label}
      countdown={counting ? formatCountdown(state.remaining) : null}
      progress={state.progress}
      tone="limit"
      details={
        <span>
          {state.label === "Registration opens in"
            ? `Opens ${formatDateTime(contest.registrationOpensAt)}, closes ${formatDateTime(contest.registrationClosesAt)}`
            : state.label === "Registration closes in"
              ? `Closes ${formatDateTime(contest.registrationClosesAt)}`
              : `Closed ${formatDateTime(contest.registrationClosesAt)}`}
        </span>
      }
    />
  );
}

const cardTones = {
  action: { icon: "bg-action-soft text-action", bar: "bg-action" },
  limit: { icon: "bg-verdict-limit/12 text-verdict-limit", bar: "bg-verdict-limit" },
};

function CountdownCard({
  icon: Icon,
  title,
  label,
  countdown,
  progress,
  tone,
  details,
}: {
  icon: LucideIcon;
  title: string;
  label: string;
  countdown: string | null;
  progress: number | null;
  tone: keyof typeof cardTones;
  details: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex h-full flex-col card px-4 py-3">
      <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
        <span className={`inline-flex size-6 items-center justify-center rounded-md ${cardTones[tone].icon}`}>
          <Icon aria-hidden="true" className="size-3.5" />
        </span>
        {title}
      </p>
      <div className="mt-2 flex flex-1 flex-wrap items-end justify-between gap-x-6 gap-y-1">
        {countdown === null ? (
          <p className="text-lg font-semibold">{label}</p>
        ) : (
          <div role="timer" aria-label={`${label} ${countdown}`}>
            <p className="text-xs text-muted">{label}</p>
            <p aria-hidden="true" className="font-mono text-3xl font-semibold tracking-tight tabular-nums">
              {countdown}
            </p>
          </div>
        )}
        <p className="flex flex-wrap gap-x-5 gap-y-0.5 text-sm text-muted tabular-nums">{details}</p>
      </div>
      {progress !== null && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-ground" aria-hidden="true">
          <div className={`h-full rounded-full ${cardTones[tone].bar}`} style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%` }} />
        </div>
      )}
    </section>
  );
}
