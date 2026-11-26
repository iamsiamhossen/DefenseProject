import { apiRequest } from "../api/client";

export interface ContestProblemSummary {
  id: string;
  label: string;
  title: string;
  timeLimitMs: number;
  memoryLimitKb: number;
}

export interface SampleTestCase {
  position: number;
  input: string;
  expectedOutput: string;
}

export interface ContestProblem extends ContestProblemSummary {
  statement: string;
  samples: SampleTestCase[];
}

const problems = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}/problems`;

export const contestProblemsApi = {
  list: (contestId: string) => apiRequest<ContestProblemSummary[]>("GET", problems(contestId)),
  get: (contestId: string, problemId: string) =>
    apiRequest<ContestProblem>("GET", `${problems(contestId)}/${encodeURIComponent(problemId)}`),
};
