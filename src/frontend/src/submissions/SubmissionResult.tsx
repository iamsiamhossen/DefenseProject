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

export function resultLabel(submission: Pick<Submission, "status" | "verdict">): ResultLabel {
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
      return submission.verdict ? verdicts[submission.verdict] : { label: "Judged", className: "text-muted", tone: "neutral" };
  }
}

export function SubmissionResult({ submission }: { submission: Pick<Submission, "status" | "verdict"> }) {
  const { label, tone, live } = resultLabel(submission);
  return (
    <Pill tone={tone} live={live}>
      {label}
    </Pill>
  );
}
