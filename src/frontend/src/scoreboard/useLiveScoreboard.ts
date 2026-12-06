import { useEffect } from "react";
import { useApiData } from "../api/useApiData";
import type { ContestPhase } from "../contests/contestsApi";
import { isLive, scoreboardRefreshMs } from "./scoreboardApi";

export function useLiveScoreboard<T>(contestId: string, load: (contestId: string) => Promise<T>, phaseOf: (data: T) => ContestPhase) {
  const result = useApiData(() => load(contestId), [contestId]);
  const { state, replace } = result;
  const live = state.status === "ready" && isLive(phaseOf(state.data));

  useEffect(() => {
    if (!live) {
      return;
    }

    const timer = setInterval(() => load(contestId).then(replace, () => undefined), scoreboardRefreshMs);
    return () => clearInterval(timer);
  }, [live, contestId, load, replace]);

  return result;
}
