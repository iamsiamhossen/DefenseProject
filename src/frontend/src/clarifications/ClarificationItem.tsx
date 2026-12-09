import type { ReactNode } from "react";
import { Pill } from "../components/Pill";
import { formatDateTime } from "../contests/contestFormat";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import type { Clarification } from "./clarificationsApi";

function kindLabel(clarification: Clarification, viewer: "participant" | "organizer"): string {
  if (clarification.isAnnouncement) {
    return "Announcement";
  }

  if (viewer === "participant" && !clarification.isMine) {
    return "Public answer";
  }

  return clarification.audience === "AllParticipants" ? "Answered for everyone" : viewer === "participant" ? "Your question" : "Question";
}

interface ClarificationItemProps {
  clarification: Clarification;
  viewer: "participant" | "organizer";
  isNew?: boolean;
  askedBy?: string | null;
  children?: ReactNode;
}

export function ClarificationItem({ clarification, viewer, isNew = false, askedBy, children }: ClarificationItemProps) {
  const subject = clarification.problemLabel ? (
    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
      <ProblemBalloon label={clarification.problemLabel} />
      {clarification.problemTitle}
    </span>
  ) : (
    <span className="font-medium text-ink">General</span>
  );

  return (
    <article className="px-4 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted tabular-nums">
        <Pill tone={clarification.isAnnouncement ? "action" : "neutral"}>{kindLabel(clarification, viewer)}</Pill>
        {isNew && <Pill tone="success">New</Pill>}
        {subject}
        {askedBy && <span>{askedBy}</span>}
        <span>{formatDateTime((clarification.askedAt ?? clarification.answeredAt)!)}</span>
      </div>
      {clarification.question && <p className="mt-2 max-w-prose whitespace-pre-wrap">{clarification.question}</p>}
      {clarification.status === "Answered" && (
        <div className="mt-3 border-l-2 border-action pl-3">
          {!clarification.isAnnouncement && (
            <p className="text-xs font-medium text-muted tabular-nums">Answer, {formatDateTime(clarification.answeredAt!)}</p>
          )}
          <p className="mt-0.5 max-w-prose whitespace-pre-wrap">{clarification.answer}</p>
        </div>
      )}
      {clarification.status === "Open" && viewer === "participant" && <p className="mt-2 text-sm text-muted">Waiting for an answer from the judges.</p>}
      {clarification.status === "Dismissed" && <p className="mt-2 text-sm text-muted">Closed without an answer.</p>}
      {children}
    </article>
  );
}
