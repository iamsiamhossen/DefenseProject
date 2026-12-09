import { Gauge, MessageCircleQuestion, UserRoundCheck, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { useApiData } from "../api/useApiData";
import { judgeIssues, type JudgeIssue } from "./judgingApi";
import { overviewApi, type OrganizerOverview } from "./overviewApi";
import { waited } from "./opsPanels";

type Tone = "attention" | "calm" | "danger";

interface Tile {
  icon: LucideIcon;
  label: string;
  value: number | null;
  detail: string;
  to?: string;
  tone: Tone;
}

const toneClasses: Record<Tone, string> = {
  attention: "text-verdict-limit",
  calm: "text-muted",
  danger: "text-danger",
};

export function OrganizerStrip() {
  const { state, reload } = useApiData(() => overviewApi.get(), []);

  return (
    <section aria-labelledby="organizer-strip-heading" className="card px-4 py-3">
      <h2 id="organizer-strip-heading" className="text-sm font-semibold">
        Needs your attention
      </h2>
      {state.status === "loading" && <p className="mt-2 text-sm text-muted">Checking students, questions and the judge…</p>}
      {state.status === "error" && (
        <p className="mt-2 text-sm text-muted">
          The organizer overview didn't load.{" "}
          <button type="button" onClick={reload} className="font-medium text-action hover:text-action-strong">
            Try again
          </button>
        </p>
      )}
      {state.status === "ready" && (
        <ul className="mt-2 grid gap-2 sm:grid-cols-3">
          {tiles(state.data).map((tile) => (
            <li key={tile.label}>
              <TileView tile={tile} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TileView({ tile }: { tile: Tile }) {
  const Icon = tile.icon;
  const body = (
    <>
      <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${toneClasses[tile.tone]}`} />
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          {tile.value !== null && (
            <span className={`text-lg font-semibold tabular-nums ${tile.tone === "calm" ? "text-ink" : toneClasses[tile.tone]}`}>{tile.value}</span>
          )}
          <span className="text-sm font-medium text-ink">{tile.label}</span>
        </span>
        <span className="block truncate text-xs text-muted">{tile.detail}</span>
      </span>
    </>
  );

  return tile.to ? (
    <Link to={tile.to} className="flex h-full gap-3 rounded-lg border border-rule px-3 py-2 transition-colors hover:border-rule-strong hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <div className="flex h-full gap-3 rounded-lg border border-dashed border-rule-strong px-3 py-2">{body}</div>
  );
}

function tiles(overview: OrganizerOverview): Tile[] {
  const clarifications = overview.openClarifications;
  const [onlyClarified] = clarifications.length === 1 ? clarifications : [];
  const openQuestions = clarifications.reduce((sum, contest) => sum + contest.open, 0);
  const issues = judgeIssues(overview.judge, Date.parse(overview.judge.serverTime));

  return [
    {
      icon: UserRoundCheck,
      label: overview.pendingStudents === 1 ? "student to approve" : "students to approve",
      value: overview.pendingStudents,
      detail: overview.pendingStudents > 0 ? "Review new accounts" : "No accounts waiting",
      to: overview.pendingStudents > 0 ? "/organizer/students?status=Pending" : undefined,
      tone: overview.pendingStudents > 0 ? "attention" : "calm",
    },
    {
      icon: MessageCircleQuestion,
      label: openQuestions === 1 ? "unanswered question" : "unanswered questions",
      value: openQuestions,
      detail: openQuestions === 0 ? "All clarifications answered" : clarifications.map((c) => `${c.title} (${c.open})`).join(", "),
      to: onlyClarified ? `/organizer/contests/${onlyClarified.contestId}/clarifications` : clarifications.length > 1 ? "/organizer/contests" : undefined,
      tone: openQuestions > 0 ? "attention" : "calm",
    },
    {
      icon: Gauge,
      label: issues.length === 0 ? "Judge healthy" : issues.length === 1 ? "judge warning" : "judge warnings",
      value: issues.length === 0 ? null : issues.length,
      detail: issues.length === 0 ? "Judging is keeping up" : issues.map(issueSummary).join(", "),
      to: "/organizer/judging",
      tone: issues.length === 0 ? "calm" : "danger",
    },
  ];
}

function issueSummary(issue: JudgeIssue): string {
  switch (issue.kind) {
    case "unconfigured":
      return "Judge0 not configured";
    case "failed":
      return `${issue.count} failed`;
    case "slow":
      return `Oldest waiting ${waited(issue.waitedMs)}`;
  }
}
