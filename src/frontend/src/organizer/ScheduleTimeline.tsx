import { formatDhakaDateTime } from "../contests/contestFormat";

interface ScheduleTimes {
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  freezeAt: string | null;
}

export function formatSpan(ms: number): string {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const parts = [days > 0 ? `${days} d` : null, hours > 0 ? `${hours} h` : null, rest > 0 && days === 0 ? `${rest} min` : null].filter(Boolean);
  return parts.length === 0 ? "0 min" : parts.join(" ");
}

const milestones = [
  { key: "registrationOpensAt", label: "Registration opens", dot: "bg-verdict-limit" },
  { key: "registrationClosesAt", label: "Registration closes", dot: "bg-verdict-limit" },
  { key: "startsAt", label: "Contest starts", dot: "bg-action" },
  { key: "endsAt", label: "Contest ends", dot: "bg-action" },
] as const;

const gapLabels = ["Registration open for", "Gap before the start", "Contest runs for"];

export function scheduleProblems(times: ScheduleTimes): string[] {
  const at = (iso: string | null) => (iso ? Date.parse(iso) : null);
  const opens = at(times.registrationOpensAt);
  const closes = at(times.registrationClosesAt);
  const starts = at(times.startsAt);
  const ends = at(times.endsAt);
  const freeze = at(times.freezeAt);
  const problems: string[] = [];
  if (opens !== null && closes !== null && closes < opens) {
    problems.push("Registration closes before it opens.");
  }

  if (closes !== null && starts !== null && closes > starts) {
    problems.push("Registration closes after the contest starts.");
  }

  if (freeze !== null && starts !== null && ends !== null && (freeze <= starts || freeze >= ends)) {
    problems.push("The freeze must fall strictly between the start and the end.");
  }

  return problems;
}

export function ScheduleTimeline(times: ScheduleTimes) {
  const values = milestones.map((milestone) => times[milestone.key]);
  if (values.every((value) => value === null)) {
    return null;
  }

  const problems = scheduleProblems(times);
  const freezeBeforeEnd = times.freezeAt && times.endsAt ? Date.parse(times.endsAt) - Date.parse(times.freezeAt) : null;

  return (
    <section aria-labelledby="schedule-timeline-heading" className="mt-6 rounded-lg border border-rule bg-surface-2 px-4 py-3">
      <h3 id="schedule-timeline-heading" className="text-sm font-semibold">
        Timeline
      </h3>
      <ol className="mt-3 grid gap-x-2 gap-y-3 md:grid-cols-4">
        {milestones.map((milestone, index) => {
          const value = values[index];
          const next = values[index + 1];
          const gap = value && next ? Date.parse(next) - Date.parse(value) : null;
          return (
            <li key={milestone.key} className="relative min-w-0 md:pr-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${value ? milestone.dot : "border border-rule-strong bg-surface"}`} />
                <span className="text-xs font-medium text-ink-soft">{milestone.label}</span>
                {index < milestones.length - 1 && <span aria-hidden="true" className="hidden h-px flex-1 bg-rule-strong md:block" />}
              </div>
              <p className="mt-1 pl-4.5 text-sm tabular-nums">{value ? formatDhakaDateTime(value) : <span className="text-muted">Not set</span>}</p>
              {gap !== null && (
                <p className={`pl-4.5 text-xs tabular-nums ${gap < 0 ? "font-medium text-danger" : "text-muted"}`}>
                  {gap < 0 ? `${formatSpan(gap)} too early` : gap === 0 && index === 1 ? "Closes at the start" : `${gapLabels[index]} ${formatSpan(gap)}`}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {freezeBeforeEnd !== null && freezeBeforeEnd > 0 && (
        <p className="mt-3 text-xs text-muted tabular-nums">Standings freeze for the last {formatSpan(freezeBeforeEnd)}.</p>
      )}
      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm font-medium text-danger">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
