import type { ContestDetails } from "../contests/contestsApi";
import { practiceLibraryId } from "../practice/practiceApi";

export const assignedByServer = "auto";

export const practiceProblemsPath = "/organizer/practice/problems";

export function organizerProblemsPath(contestId: string): string {
  return contestId === practiceLibraryId ? practiceProblemsPath : `/organizer/contests/${contestId}/problems`;
}

export function problemsHome(contest: ContestDetails): { to: string; label: string } {
  return contest.isPracticeLibrary ? { to: "/practice", label: "Practice problems" } : { to: `/organizer/contests/${contest.id}`, label: contest.title };
}

export function problemsEditable(contest: ContestDetails): boolean {
  return contest.isPracticeLibrary === true || contest.phase === "Draft" || contest.phase === "Published";
}

export function requiresHiddenTestCase(contest: ContestDetails): boolean {
  return contest.isPracticeLibrary === true || contest.phase === "Published";
}

export function practiceRedirect(pathname: string): string | null {
  const organizer = pathname.match(new RegExp(`^/organizer/contests/${practiceLibraryId}(?:/(.*))?$`));
  if (organizer) {
    const rest = organizer[1] ?? "";
    const problem = rest.match(/^problems\/([^/]+)(\/edit)?\/?$/);
    if (rest.startsWith("problems/new/")) {
      return `${practiceProblemsPath}/new/internal`;
    }

    return problem ? `${practiceProblemsPath}/${problem[1]}${problem[2] ?? ""}` : "/practice";
  }

  return new RegExp(`^/contests/${practiceLibraryId}(?:/scoreboard)?/?$`).test(pathname) ? "/practice" : null;
}
