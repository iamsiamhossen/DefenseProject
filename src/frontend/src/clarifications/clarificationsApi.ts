import { apiRequest } from "../api/client";

export type ClarificationStatus = "Open" | "Answered" | "Dismissed";

export type ClarificationAudience = "Asker" | "AllParticipants";

export interface Clarification {
  id: string;
  problemId: string | null;
  problemLabel: string | null;
  problemTitle: string | null;
  isAnnouncement: boolean;
  isMine: boolean;
  askedBy: string | null;
  question: string | null;
  askedAt: string | null;
  status: ClarificationStatus;
  audience: ClarificationAudience | null;
  answer: string | null;
  answeredAt: string | null;
}

export interface OrganizerClarification {
  clarification: Clarification;
  participant: string | null;
  answeredBy: string | null;
}

export const clarificationRefreshMs = 30_000;

export const clarificationTextLimit = 2000;

const participant = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}/clarifications`;
const organizer = (contestId: string) => `/api/organizer/contests/${encodeURIComponent(contestId)}`;

export const clarificationsApi = {
  list: (contestId: string) => apiRequest<Clarification[]>("GET", participant(contestId)),
  ask: (contestId: string, problemId: string | null, question: string) =>
    apiRequest<Clarification>("POST", participant(contestId), { problemId, question }),
};

export const organizerClarificationsApi = {
  list: (contestId: string) => apiRequest<OrganizerClarification[]>("GET", `${organizer(contestId)}/clarifications`),
  answer: (contestId: string, clarificationId: string, answer: string, audience: ClarificationAudience) =>
    apiRequest<void>("POST", `${organizer(contestId)}/clarifications/${encodeURIComponent(clarificationId)}/answer`, { answer, audience }),
  dismiss: (contestId: string, clarificationId: string) =>
    apiRequest<void>("POST", `${organizer(contestId)}/clarifications/${encodeURIComponent(clarificationId)}/dismiss`),
  announce: (contestId: string, problemId: string | null, text: string) =>
    apiRequest<{ id: string }>("POST", `${organizer(contestId)}/announcements`, { problemId, text }),
};
