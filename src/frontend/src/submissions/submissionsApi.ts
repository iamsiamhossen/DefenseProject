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
}

export interface SubmissionDetail {
  submission: Submission;
  sourceCode: string;
}

const contest = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}`;

export const submissionsApi = {
  languages: () => apiRequest<SubmissionLanguage[]>("GET", "/api/submission-languages"),
  submit: (contestId: string, problemId: string, language: string, sourceCode: string) =>
    apiRequest<Submission>("POST", `${contest(contestId)}/problems/${encodeURIComponent(problemId)}/submissions`, { language, sourceCode }),
  list: (contestId: string, problemId?: string) =>
    apiRequest<Submission[]>(
      "GET",
      `${contest(contestId)}/submissions${problemId ? `?problemId=${encodeURIComponent(problemId)}` : ""}`,
    ),
  get: (contestId: string, submissionId: string) =>
    apiRequest<SubmissionDetail>("GET", `${contest(contestId)}/submissions/${encodeURIComponent(submissionId)}`),
};

export function isAwaitingResult(submission: Submission): boolean {
  return submission.status === "Pending" || submission.status === "Processing" || submission.status === "AwaitingRemoteVerdict";
}
