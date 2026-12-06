import { useEffect, useState } from "react";
import { scoreboardApi } from "../scoreboard/scoreboardApi";
import { problemSolveStats, type ProblemStats } from "../scoreboard/ScoreboardTable";

export function useProblemSolveStats(contestId: string): Map<string, ProblemStats> | null {
  const [stats, setStats] = useState<Map<string, ProblemStats> | null>(null);

  useEffect(() => {
    let active = true;
    scoreboardApi.get(contestId).then(
      (scoreboard) => active && setStats(problemSolveStats(scoreboard)),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [contestId]);

  return stats;
}
