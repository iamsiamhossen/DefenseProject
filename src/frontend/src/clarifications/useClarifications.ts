import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useApiData } from "../api/useApiData";
import type { ContestPhase } from "../contests/contestsApi";
import { clarificationRefreshMs, clarificationsApi, type Clarification } from "./clarificationsApi";

const seenEvent = "kyau-clarifications-seen";
const seenKey = (contestId: string) => `kyau-clarifications-seen:${contestId}`;

export function isClarificationLive(phase: ContestPhase): boolean {
  return phase === "Published" || phase === "Running" || phase === "Ended";
}

function readSeen(contestId: string): string {
  try {
    return localStorage.getItem(seenKey(contestId)) ?? "";
  } catch {
    return "";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(seenEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(seenEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);

export function latestUpdate(clarifications: Clarification[]): string {
  return clarifications.reduce((latest, c) => (time(c.answeredAt) > time(latest) ? c.answeredAt! : latest), "");
}

export function isUnread(clarification: Clarification, seenAt: string): boolean {
  return time(clarification.answeredAt) > time(seenAt);
}

export function useClarificationsSeen(contestId: string) {
  const seenAt = useSyncExternalStore(subscribe, () => readSeen(contestId));
  const markSeen = useCallback(
    (clarifications: Clarification[]) => {
      const latest = latestUpdate(clarifications);
      if (time(latest) <= time(readSeen(contestId))) {
        return;
      }

      try {
        localStorage.setItem(seenKey(contestId), latest);
      } catch {
        return;
      }

      window.dispatchEvent(new Event(seenEvent));
    },
    [contestId],
  );

  return { seenAt, markSeen };
}

export function useClarifications(contestId: string, live: boolean) {
  const result = useApiData(() => clarificationsApi.list(contestId), [contestId]);
  const { replace } = result;

  useEffect(() => {
    if (!live) {
      return;
    }

    const timer = setInterval(() => clarificationsApi.list(contestId).then(replace, () => undefined), clarificationRefreshMs);
    return () => clearInterval(timer);
  }, [live, contestId, replace]);

  return result;
}
