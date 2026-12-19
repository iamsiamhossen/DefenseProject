import { apiRequest } from "../api/client";
import type { ProblemDifficulty, ProblemTag } from "../problems/problemClassification";

export interface PracticeProblem {
  id: string;
  contestId: string;
  contestTitle: string;
  label: string;
  title: string;
  timeLimitMs: number;
  memoryLimitKb: number;
  finalizedAt: string;
  difficulty: ProblemDifficulty | null;
  tags: ProblemTag[];
  acceptedSubmissions: number;
  judgedSubmissions: number;
  solved: boolean | null;
  attempts: number | null;
}

export const practiceLibraryId = "0199d000-0000-7000-8000-00000000d001";

export function sourceTitle({ contestId, contestTitle }: { contestId: string; contestTitle: string }): string {
  return contestId === practiceLibraryId ? "Gym" : contestTitle;
}

export function practiceTag(contestId: string): string {
  return contestId === practiceLibraryId ? "Gym" : "After the contest";
}

export const practiceApi = {
  list: () => apiRequest<PracticeProblem[]>("GET", "/api/practice/problems"),
};
