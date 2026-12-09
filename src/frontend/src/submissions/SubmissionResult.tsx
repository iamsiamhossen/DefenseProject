import { Pill, type PillTone } from "../components/Pill";
import type { Submission, Verdict } from "./submissionsApi";

interface ResultLabel {
  label: string;
  className: string;
  tone: PillTone;
  live?: boolean;
}

const verdicts: Record<Verdict, ResultLabel> = {
  Accepted: { label: "Accepted", className: "text-success", tone: "success" },
  WrongAnswer: { label: "Wrong answer", className: "text-danger", tone: "danger" },
  TimeLimitExceeded: { label: "Time limit exceeded", className: "text-verdict-limit", tone: "limit" },
  MemoryLimitExceeded: { label: "Memory limit exceeded", className: "text-verdict-limit", tone: "limit" },
  RuntimeError: { label: "Runtime error", className: "text-danger", tone: "danger" },
  CompilationError: { label: "Compilation error", className: "text-accent", tone: "accent" },
};

export function resultLabel(submission: Pick<Submission, "status" | "verdict">, failedTestNumber: number | null = null): ResultLabel {
  switch (submission.status) {
    case "Pending":
      return { label: "In queue", className: "text-muted", tone: "neutral", live: true };
    case "Processing":
    case "AwaitingRemoteVerdict":
      return { label: "Judging", className: "text-muted", tone: "action", live: true };
    case "Failed":
      return { label: "Under review", className: "text-muted", tone: "neutral" };
    case "Cancelled":
      return { label: "Cancelled", className: "text-muted", tone: "neutral" };
    case "Completed":
      if (!submission.verdict) {
        return { label: "Judged", className: "text-muted", tone: "neutral" };
      }

      return failedTestNumber === null
        ? verdicts[submission.verdict]
        : { ...verdicts[submission.verdict], label: `${verdicts[submission.verdict].label} on test ${failedTestNumber}` };
  }
}

export function SubmissionResult({ submission, failedTestNumber = null }: { submission: Pick<Submission, "status" | "verdict">; failedTestNumber?: number | null }) {
  const { label, tone, live } = resultLabel(submission, failedTestNumber);
  return (
    <Pill tone={tone} live={live}>
      {label}
    </Pill>
  );
}
