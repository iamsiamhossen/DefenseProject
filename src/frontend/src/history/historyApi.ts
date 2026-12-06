import { apiRequest } from "../api/client";
import type { ContestMode, ContestPhase } from "../contests/contestsApi";
import type { RegistrationStatus } from "../participation/participationApi";

export interface ContestHistoryItem {
  contestId: string;
  title: string;
  mode: ContestMode;
  phase: ContestPhase;
  startsAt: string;
  endsAt: string;
  registeredAt: string;
  status: RegistrationStatus;
  team: { name: string; members: string[] } | null;
  result: { rank: number | null; participants: number; solvedCount: number; totalPenalty: number } | null;
}

export const historyApi = {
  list: () => apiRequest<ContestHistoryItem[]>("GET", "/api/me/contest-history"),
};
