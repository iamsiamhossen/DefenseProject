import { apiRequest } from "../api/client";
import type { Submission, SubmissionStatus } from "../submissions/submissionsApi";
import { slowJudgingMs } from "./liveApi";

export interface JudgeQueue {
  serverTime: string;
  judge0Configured: boolean;
  pending: number;
  processing: number;
  awaitingRemoteVerdict: number;
  failed: number;
  oldestWaitingAt: string | null;
  lastJudgedAt: string | null;
}

export interface MonitorSubmission {
  contestId: string;
  contestTitle: string;
  submission: Submission;
  participant: string;
  failureReason: string | null;
  failedTestNumber: number | null;
}

export interface JudgingMonitor {
  queue: JudgeQueue;
  submissions: MonitorSubmission[];
}

export const judgingRefreshMs = 10_000;

export type JudgeIssue = { kind: "unconfigured" } | { kind: "failed"; count: number } | { kind: "slow"; waitedMs: number };

export function judgeIssues(queue: JudgeQueue, serverNow: number): JudgeIssue[] {
  const issues: JudgeIssue[] = [];
  if (!queue.judge0Configured) {
    issues.push({ kind: "unconfigured" });
  }

  if (queue.failed > 0) {
    issues.push({ kind: "failed", count: queue.failed });
  }

  const waitedMs = queue.oldestWaitingAt ? serverNow - Date.parse(queue.oldestWaitingAt) : 0;
  if (waitedMs > slowJudgingMs) {
    issues.push({ kind: "slow", waitedMs });
  }

  return issues;
}

export const judgingApi = {
  get: (status?: SubmissionStatus) => apiRequest<JudgingMonitor>("GET", `/api/organizer/judging${status ? `?status=${status}` : ""}`),
};
