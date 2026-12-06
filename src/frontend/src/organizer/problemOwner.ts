import type { ContestDetails } from "../contests/contestsApi";

export const assignedByServer = "auto";

export function problemsHome(contest: ContestDetails): { to: string; label: string } {
  return contest.isPracticeLibrary ? { to: "/practice", label: "Practice problems" } : { to: `/organizer/contests/${contest.id}`, label: contest.title };
}

export function problemsEditable(contest: ContestDetails): boolean {
  return contest.isPracticeLibrary === true || contest.phase === "Draft" || contest.phase === "Published";
}

export function requiresHiddenTestCase(contest: ContestDetails): boolean {
  return contest.isPracticeLibrary === true || contest.phase === "Published";
}
