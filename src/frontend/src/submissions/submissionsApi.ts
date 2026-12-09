import { apiRequest } from "../api/client";

export interface SubmissionLanguage {
  id: string;
  name: string;
}

export type SubmissionStatus = "Pending" | "Processing" | "AwaitingRemoteVerdict" | "Completed" | "Failed" | "Cancelled";

export type Verdict = "Accepted" | "WrongAnswer" | "TimeLimitExceeded" | "MemoryLimitExceeded" | "RuntimeError" | "CompilationError";

export interface Submission {
  id: string;
  problemId: string;
  problemLabel: string;
  problemTitle: string;
  language: string;
  languageName: string;
  submittedBy: string;
  receivedAt: string;
  status: SubmissionStatus;
  verdict: Verdict | null;
  executionTimeMs: number | null;
  memoryKb: number | null;
  isPractice: boolean;
}

export type TestRunOutcome = "Passed" | "WrongAnswer" | "TimeLimitExceeded" | "MemoryLimitExceeded" | "RuntimeError";

export interface TestRunResult {
  number: number;
  outcome: TestRunOutcome;
  input: string;
  expectedOutput: string;
  output: string;
  errorOutput: string;
  timeMs: number | null;
  memoryKb: number | null;
  truncated: boolean;
}

export interface CodeRunResult {
  compilationError: boolean;
  compilerOutput: string;
  tests: TestRunResult[];
}

export type CustomRunOutcome = "Finished" | "TimeLimitExceeded" | "MemoryLimitExceeded" | "RuntimeError";

export interface CustomRunResult {
  compilationError: boolean;
  compilerOutput: string;
  outcome: CustomRunOutcome | null;
  output: string;
  errorOutput: string;
  timeMs: number | null;
  memoryKb: number | null;
  truncated: boolean;
}

export interface SubmissionDetail {
  submission: Submission;
  sourceCode: string | null;
}

const contest = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}`;

export const submissionsApi = {
  languages: () => apiRequest<SubmissionLanguage[]>("GET", "/api/submission-languages"),
  submit: (contestId: string, problemId: string, language: string, sourceCode: string) =>
    apiRequest<Submission>("POST", `${contest(contestId)}/problems/${encodeURIComponent(problemId)}/submissions`, { language, sourceCode }),
  run: (contestId: string, problemId: string, language: string, sourceCode: string) =>
    apiRequest<CodeRunResult>("POST", `${contest(contestId)}/problems/${encodeURIComponent(problemId)}/runs`, { language, sourceCode }),
  runCustom: (contestId: string, problemId: string, language: string, sourceCode: string, input: string) =>
    apiRequest<CustomRunResult>("POST", `${contest(contestId)}/problems/${encodeURIComponent(problemId)}/custom-runs`, { language, sourceCode, input }),
  list: (contestId: string, problemId?: string) =>
    apiRequest<Submission[]>(
      "GET",
      `${contest(contestId)}/submissions${problemId ? `?problemId=${encodeURIComponent(problemId)}` : ""}`,
    ),
  get: (contestId: string, submissionId: string) =>
    apiRequest<SubmissionDetail>("GET", `${contest(contestId)}/submissions/${encodeURIComponent(submissionId)}`),
};

export interface OrganizerSubmission {
  submission: Submission;
  participant: string;
  failureReason: string | null;
  cancellationReason: string | null;
  failedTestNumber: number | null;
}

export interface OrganizerSubmissionDetail extends OrganizerSubmission {
  sourceCode: string;
}

const organizerSubmissions = (contestId: string) => `/api/organizer/contests/${encodeURIComponent(contestId)}/submissions`;

export const organizerSubmissionsApi = {
  list: (contestId: string, status?: SubmissionStatus) =>
    apiRequest<OrganizerSubmission[]>("GET", `${organizerSubmissions(contestId)}${status ? `?status=${status}` : ""}`),
  get: (contestId: string, submissionId: string) =>
    apiRequest<OrganizerSubmissionDetail>("GET", `${organizerSubmissions(contestId)}/${encodeURIComponent(submissionId)}`),
  retry: (contestId: string, submissionId: string) =>
    apiRequest<void>("POST", `${organizerSubmissions(contestId)}/${encodeURIComponent(submissionId)}/retry`),
  cancel: (contestId: string, submissionId: string, reason: string) =>
    apiRequest<void>("POST", `${organizerSubmissions(contestId)}/${encodeURIComponent(submissionId)}/cancel`, { reason }),
  rejudge: (contestId: string, submissionId: string) =>
    apiRequest<void>("POST", `${organizerSubmissions(contestId)}/${encodeURIComponent(submissionId)}/rejudge`),
  rejudgeAll: (contestId: string, problemId?: string) =>
    apiRequest<{ rejudged: number }>("POST", `${organizerSubmissions(contestId)}/rejudge${problemId ? `?problemId=${encodeURIComponent(problemId)}` : ""}`),
};

export function isAwaitingResult(submission: Submission): boolean {
  return submission.status === "Pending" || submission.status === "Processing" || submission.status === "AwaitingRemoteVerdict";
}
