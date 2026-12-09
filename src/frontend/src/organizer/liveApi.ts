import { apiRequest } from "../api/client";
import type { ContestPhase } from "../contests/contestsApi";

export interface LiveBucket {
  startMinute: number;
  accepted: number;
  other: number;
}

export interface LiveProblem {
  id: string;
  label: string;
  title: string;
  attempts: number;
  judged: number;
  accepted: number;
  solvedBy: number;
  firstSolve: { name: string; minute: number } | null;
}

export interface NotArrived {
  registrationId: string;
  name: string;
  members: string[];
}

export interface LiveOperations {
  phase: ContestPhase;
  serverTime: string;
  startsAt: string;
  endsAt: string;
  freezeAt: string | null;
  isPublicBoardFrozen: boolean;
  participants: { registered: number; active: number; disqualified: number };
  queue: {
    pending: number;
    processing: number;
    awaitingRemoteVerdict: number;
    failed: number;
    completed: number;
    cancelled: number;
    oldestWaitingAt: string | null;
    lastJudgedAt: string | null;
  };
  problems: LiveProblem[];
  bucketMinutes: number;
  timeline: LiveBucket[];
  notArrived: NotArrived[];
}

export const liveRefreshMs = 10_000;

export const slowJudgingMs = 2 * 60_000;

export const liveApi = {
  get: (contestId: string) => apiRequest<LiveOperations>("GET", `/api/organizer/contests/${encodeURIComponent(contestId)}/live`),
};
