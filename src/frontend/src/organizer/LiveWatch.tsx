import { useEffect } from "react";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { Countdown } from "../components/Countdown";
import { useNow } from "../contests/ContestClock";
import type { ContestListItem } from "../contests/contestsApi";
import { participantsApi, type Participant } from "./participantsApi";

export const liveWatchRefreshMs = 15_000;
const namesShown = 6;

export function LiveWatch({ contests }: { contests: ContestListItem[] }) {
  if (contests.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="live-watch-heading" className="space-y-3">
      <h2 id="live-watch-heading" className="display text-xl">
        Live now
      </h2>
      {contests.map((contest) => (
        <RunningContest key={contest.id} contest={contest} />
      ))}
    </section>
  );
}

function summarize(participants: Participant[]) {
  const active = participants.filter((p) => p.status === "Active");
  return {
    active: active.length,
    away: active.filter((p) => p.signals.awayNow),
    flagged: active.filter((p) => p.signals.windowLeaves + p.signals.fullscreenExits + p.signals.externalPastes > 0).length,
    windowLeaves: active.reduce((sum, p) => sum + p.signals.windowLeaves, 0),
    fullscreenExits: active.reduce((sum, p) => sum + p.signals.fullscreenExits, 0),
    externalPastes: active.reduce((sum, p) => sum + p.signals.externalPastes, 0),
  };
}

function RunningContest({ contest }: { contest: ContestListItem }) {
  const { state, replace } = useApiData(() => participantsApi.list(contest.id, ""), [contest.id]);
  const now = useNow();

  useEffect(() => {
    const timer = setInterval(() => participantsApi.list(contest.id, "").then(replace, () => undefined), liveWatchRefreshMs);
    return () => clearInterval(timer);
  }, [contest.id, replace]);

  const summary = state.status === "ready" ? summarize(state.data) : null;

  return (
    <article aria-labelledby={`live-${contest.id}`} className="overflow-hidden rounded-xl border border-rule bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
        <div className="min-w-0">
          <h3 id={`live-${contest.id}`} className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true" className="size-2 rounded-full bg-success motion-safe:animate-pulse" />
            <span className="truncate">{contest.title}</span>
          </h3>
          <p className="mt-1">
            <Countdown ms={Date.parse(contest.endsAt) - now} label="Ends in" size="sm" />
          </p>
        </div>
        <div className="flex flex-wrap gap-4 text-sm font-medium">
          <Link to={`/organizer/contests/${contest.id}#participants`} className="text-action hover:text-action-strong">
            Signals
          </Link>
          <Link to={`/organizer/contests/${contest.id}/live`} className="text-action hover:text-action-strong">
            Live view
          </Link>
        </div>
      </div>

      {state.status === "loading" && <p className="px-4 py-3 text-sm text-muted">Checking participants…</p>}
      {state.status === "error" && <p className="px-4 py-3 text-sm text-muted">Participant activity couldn't load. It retries every 15 seconds.</p>}
      {summary && (
        <>
          <dl className="grid grid-cols-2 divide-rule border-rule sm:grid-cols-5 sm:divide-x">
            <Figure label="Competing" value={summary.active} />
            <Figure label="Away now" value={summary.away.length} tone={summary.away.length > 0 ? "danger" : undefined} />
            <Figure label="With signals" value={summary.flagged} tone={summary.flagged > 0 ? "limit" : undefined} />
            <Figure label="Window leaves" value={summary.windowLeaves} />
            <Figure label="Full screen exits, pastes" value={`${summary.fullscreenExits}, ${summary.externalPastes}`} />
          </dl>
          {summary.away.length > 0 && (
            <div className="border-t border-rule bg-danger/5 px-4 py-2.5 text-sm">
              <span className="font-semibold text-danger">Away now:</span>{" "}
              {summary.away
                .slice(0, namesShown)
                .map((p) => p.name)
                .join(", ")}
              {summary.away.length > namesShown && ` and ${summary.away.length - namesShown} more`}
            </div>
          )}
        </>
      )}
    </article>
  );
}

function Figure({ label, value, tone }: { label: string; value: number | string; tone?: "danger" | "limit" }) {
  const color = tone === "danger" ? "text-danger" : tone === "limit" ? "text-verdict-limit" : "text-ink";
  return (
    <div className="px-4 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`display mt-0.5 text-2xl ${color}`}>{value}</dd>
    </div>
  );
}
