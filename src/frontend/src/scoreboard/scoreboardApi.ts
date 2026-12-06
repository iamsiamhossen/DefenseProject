import { apiRequest } from "../api/client";
import type { ContestPhase, OrganizerContest } from "../contests/contestsApi";

export interface ScoreboardProblem {
  id: string;
  label: string;
  title: string;
}

export interface ProblemResult {
  problemId: string;
  isSolved: boolean;
  penalizedAttempts: number;
  solvedAtMinute: number | null;
}

export interface ScoreboardRow {
  rank: number | null;
  isDisqualified: boolean;
  displayName: string;
  solvedCount: number;
  totalPenalty: number;
  isMine: boolean;
  problems: ProblemResult[];
}

export interface Scoreboard {
  phase: ContestPhase;
  startsAt: string;
  freezeAt: string | null;
  isPublicBoardFrozen: boolean;
  finalizedAt: string | null;
  problems: ScoreboardProblem[];
  rows: ScoreboardRow[];
}

export interface OrganizerScoreboard {
  scoreboard: Scoreboard;
  unresolvedSubmissions: number;
}

export const scoreboardRefreshMs = 30_000;

export const scoreboardApi = {
  get: (contestId: string) => apiRequest<Scoreboard>("GET", `/api/contests/${encodeURIComponent(contestId)}/scoreboard`),
  getFull: (contestId: string) =>
    apiRequest<OrganizerScoreboard>("GET", `/api/organizer/contests/${encodeURIComponent(contestId)}/scoreboard`),
  finalize: (contestId: string) =>
    apiRequest<OrganizerContest>("POST", `/api/organizer/contests/${encodeURIComponent(contestId)}/finalize`),
};

export function isLive(phase: ContestPhase): boolean {
  return phase === "Running" || phase === "Ended";
}
