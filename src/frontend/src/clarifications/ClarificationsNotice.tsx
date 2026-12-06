import { Link } from "react-router";
import { isUnread, useClarifications, useClarificationsSeen } from "./useClarifications";

const excerptLength = 160;

function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > excerptLength ? `${line.slice(0, excerptLength - 1)}…` : line;
}

export function ClarificationsNotice({ contestId, live, quiet = false }: { contestId: string; live: boolean; quiet?: boolean }) {
  const { state } = useClarifications(contestId, live);
  const { seenAt, markSeen } = useClarificationsSeen(contestId);
  const path = `/contests/${contestId}/clarifications`;
  const unread = state.status === "ready" ? state.data.filter((c) => isUnread(c, seenAt)) : [];
  const latest = unread[0];

  if (state.status !== "ready" || !latest) {
    return quiet ? null : (
      <Link to={path} className="text-sm font-medium text-action hover:text-action-strong">
        Clarifications
      </Link>
    );
  }

  const heading = latest.isAnnouncement ? "New announcement" : latest.isMine ? (latest.status === "Dismissed" ? "Your question was closed" : "Answer to your question") : "New answer for everyone";
  return (
    <div role="status" className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-lg border border-action/40 bg-surface px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-action">
          {heading}
          {latest.problemLabel && <span className="font-medium text-muted"> about problem {latest.problemLabel}</span>}
        </p>
        <p className="mt-0.5 text-sm">{latest.status === "Answered" ? excerpt(latest.answer ?? "") : "The judges closed it without an answer."}</p>
      </div>
      <div className="flex items-center gap-3 text-sm font-medium">
        <Link to={path} className="text-action hover:text-action-strong">
          Read clarifications ({unread.length} new)
        </Link>
        <button type="button" className="text-muted hover:text-ink" onClick={() => markSeen(state.data)}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
