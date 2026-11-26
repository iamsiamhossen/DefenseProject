import type { Submission, Verdict } from "./submissionsApi";

const verdicts: Record<Verdict, { label: string; className: string }> = {
  Accepted: { label: "Accepted", className: "text-success" },
  WrongAnswer: { label: "Wrong answer", className: "text-danger" },
  TimeLimitExceeded: { label: "Time limit exceeded", className: "text-verdict-limit" },
  MemoryLimitExceeded: { label: "Memory limit exceeded", className: "text-verdict-limit" },
  RuntimeError: { label: "Runtime error", className: "text-verdict-runtime" },
  CompilationError: { label: "Compilation error", className: "text-muted" },
};

export function resultLabel(submission: Pick<Submission, "status" | "verdict">): { label: string; className: string } {
  switch (submission.status) {
    case "Pending":
      return { label: "In queue", className: "text-muted" };
    case "Processing":
    case "AwaitingRemoteVerdict":
      return { label: "Judging", className: "text-muted" };
    case "Failed":
      return { label: "Under review", className: "text-muted" };
    case "Cancelled":
      return { label: "Cancelled", className: "text-muted" };
    case "Completed":
      return submission.verdict ? verdicts[submission.verdict] : { label: "Judged", className: "text-muted" };
  }
}

export function SubmissionResult({ submission }: { submission: Pick<Submission, "status" | "verdict"> }) {
  const { label, className } = resultLabel(submission);
  return <span className={`font-semibold ${className}`}>{label}</span>;
}
