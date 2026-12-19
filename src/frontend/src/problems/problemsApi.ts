import { apiRequest } from "../api/client";
import type { ProblemDifficulty, ProblemTag } from "./problemClassification";
import type { CodeRunResult } from "../submissions/submissionsApi";

export type ProblemType = "Internal" | "Toph";

export interface ProblemSummary {
  id: string;
  label: string;
  title: string;
  type: ProblemType;
  timeLimitMs: number | null;
  memoryLimitKb: number | null;
  sampleCount: number;
  hiddenCount: number;
}

export interface GymCopy {
  id: string;
  label: string;
  title: string;
}

export interface TestCasePreview {
  position: number;
  isSample: boolean;
  inputPreview: string;
  inputLength: number;
  outputPreview: string;
  outputLength: number;
}

export interface ProblemDetail {
  id: string;
  contestId: string;
  label: string;
  title: string;
  type: ProblemType;
  statement: string | null;
  timeLimitMs: number | null;
  memoryLimitKb: number | null;
  externalProblemId: string | null;
  externalProblemUrl: string | null;
  difficulty: ProblemDifficulty | null;
  tags: ProblemTag[];
  outputChecking: OutputChecking | null;
  testCases: TestCasePreview[];
}

export interface OutputChecking {
  caseSensitive: boolean;
  spaceChangeSensitive: boolean;
  floatAbsoluteTolerance: number | null;
  floatRelativeTolerance: number | null;
}

export interface TestCase {
  position: number;
  isSample: boolean;
  input: string;
  expectedOutput: string;
}

export interface InternalProblemInput {
  label: string;
  title: string;
  statement: string;
  timeLimitMs: number;
  memoryLimitKb: number;
  outputChecking: OutputChecking;
}

export interface TophProblemInput {
  label: string;
  title: string;
  externalProblemId: string;
  externalProblemUrl: string;
}

export interface TestCaseInput {
  input: string;
  expectedOutput: string;
  isSample: boolean;
}

const problems = (contestId: string) => `/api/organizer/contests/${encodeURIComponent(contestId)}/problems`;
const problem = (contestId: string, problemId: string) => `${problems(contestId)}/${encodeURIComponent(problemId)}`;
const testCase = (contestId: string, problemId: string, position: number) => `${problem(contestId, problemId)}/test-cases/${position}`;

export const problemsApi = {
  list: (contestId: string) => apiRequest<ProblemSummary[]>("GET", problems(contestId)),
  get: (contestId: string, problemId: string) => apiRequest<ProblemDetail>("GET", problem(contestId, problemId)),
  createInternal: (contestId: string, input: InternalProblemInput, testCases: TestCaseInput[]) =>
    apiRequest<ProblemDetail>("POST", `${problems(contestId)}/internal`, { ...input, testCases }),
  copyFromGym: (contestId: string, gymProblemId: string, label: string) =>
    apiRequest<ProblemDetail>("POST", `${problems(contestId)}/from-gym`, { gymProblemId, label }),
  copyToGym: (contestId: string, problemIds: string[]) => apiRequest<GymCopy[]>("POST", `${problems(contestId)}/copy-to-gym`, { problemIds }),
  createToph: (contestId: string, input: TophProblemInput) => apiRequest<ProblemDetail>("POST", `${problems(contestId)}/toph`, input),
  updateInternal: (contestId: string, problemId: string, input: InternalProblemInput) =>
    apiRequest<ProblemDetail>("PUT", `${problem(contestId, problemId)}/internal`, input),
  classify: (contestId: string, problemId: string, difficulty: ProblemDifficulty | null, tags: ProblemTag[]) =>
    apiRequest<ProblemDetail>("PUT", `${problem(contestId, problemId)}/classification`, { difficulty, tags }),
  updateToph: (contestId: string, problemId: string, input: TophProblemInput) =>
    apiRequest<ProblemDetail>("PUT", `${problem(contestId, problemId)}/toph`, input),
  remove: (contestId: string, problemId: string) => apiRequest<void>("DELETE", problem(contestId, problemId)),
  addTestCase: (contestId: string, problemId: string, input: TestCaseInput) =>
    apiRequest<TestCase>("POST", `${problem(contestId, problemId)}/test-cases`, input),
  getTestCase: (contestId: string, problemId: string, position: number) =>
    apiRequest<TestCase>("GET", testCase(contestId, problemId, position)),
  updateTestCase: (contestId: string, problemId: string, position: number, input: Omit<TestCaseInput, "isSample">) =>
    apiRequest<TestCase>("PUT", testCase(contestId, problemId, position), input),
  removeTestCase: (contestId: string, problemId: string, position: number) =>
    apiRequest<void>("DELETE", testCase(contestId, problemId, position)),
  run: (contestId: string, problemId: string, language: string, sourceCode: string) =>
    apiRequest<CodeRunResult>("POST", `${problems(contestId)}/${encodeURIComponent(problemId)}/runs`, { language, sourceCode }),
};

export function formatLimits(problem: Pick<ProblemSummary, "timeLimitMs" | "memoryLimitKb">): string {
  if (problem.timeLimitMs === null || problem.memoryLimitKb === null) {
    return "";
  }

  return `${formatTimeLimit(problem.timeLimitMs)}, ${formatMemoryLimit(problem.memoryLimitKb)}`;
}

export function judgedTestNumber(testCases: Pick<TestCasePreview, "position">[], position: number): number | null {
  const index = [...testCases].sort((a, b) => a.position - b.position).findIndex((testCase) => testCase.position === position);
  return index < 0 ? null : index + 1;
}

export function formatOutputChecking(checking: OutputChecking): string {
  const parts = [
    checking.caseSensitive ? "Case-sensitive" : "Ignores case",
    checking.spaceChangeSensitive ? "exact whitespace" : "any whitespace",
  ];
  if (checking.floatAbsoluteTolerance !== null) {
    parts.push(`absolute tolerance ${checking.floatAbsoluteTolerance}`);
  }
  if (checking.floatRelativeTolerance !== null) {
    parts.push(`relative tolerance ${checking.floatRelativeTolerance}`);
  }
  return parts.join(", ");
}

export function formatTimeLimit(timeLimitMs: number): string {
  return `${(timeLimitMs / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} s`;
}

export function formatMemoryLimit(memoryLimitKb: number): string {
  return `${(memoryLimitKb / 1024).toLocaleString(undefined, { maximumFractionDigits: 2 })} MB`;
}
