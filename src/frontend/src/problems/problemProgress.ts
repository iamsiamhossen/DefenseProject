import { useEffect, useState } from "react";
import { historyRefreshMs } from "../submissions/SubmissionHistory";
import { isAwaitingResult, submissionsApi, type Submission } from "../submissions/submissionsApi";

export interface ProblemProgress {
  solved: boolean;
  attempts: number;
}

export function progressByProblem(submissions: Submission[]): Map<string, ProblemProgress> {
  const progress = new Map<string, ProblemProgress>();
  for (const submission of submissions) {
    if (submission.status === "Cancelled") {
      continue;
    }

    const current = progress.get(submission.problemId) ?? { solved: false, attempts: 0 };
    progress.set(submission.problemId, {
      solved: current.solved || (submission.status === "Completed" && submission.verdict === "Accepted"),
      attempts: current.attempts + 1,
    });
  }

  return progress;
}

export function useProblemProgress(contestId: string, refreshKey = 0): Map<string, ProblemProgress> {
  const [progress, setProgress] = useState<Map<string, ProblemProgress>>(() => new Map());
  const [awaiting, setAwaiting] = useState(false);
  const [poll, setPoll] = useState(0);

  useEffect(() => {
    let active = true;
    submissionsApi.list(contestId).then(
      (submissions) => {
        if (active) {
          setProgress(progressByProblem(submissions));
          setAwaiting(submissions.some(isAwaitingResult));
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [contestId, refreshKey, poll]);

  useEffect(() => {
    if (!awaiting) {
      return;
    }

    const timer = setInterval(() => setPoll((count) => count + 1), historyRefreshMs);
    return () => clearInterval(timer);
  }, [awaiting]);

  return progress;
}

export function progressLabel(progress: ProblemProgress | undefined): string {
  if (!progress) {
    return "Not attempted";
  }

  if (progress.solved) {
    return "Solved";
  }

  return progress.attempts === 1 ? "1 try" : `${progress.attempts} tries`;
}
