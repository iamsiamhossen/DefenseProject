import { Link } from "react-router";
import { formatDateTime, formatDuration, modeLabels, registrationStatus } from "./contestFormat";
import type { ContestListItem } from "./contestsApi";
import { PhasePill } from "./PhasePill";

interface ContestTableProps {
  caption: string;
  contests: ContestListItem[];
  linkTo: (contest: ContestListItem) => string;
  showPhase?: boolean;
  showScoreboard?: boolean;
}

function registered(contest: ContestListItem): string {
  const count = contest.participantCount;
  return contest.mode === "Team" ? `${count} ${count === 1 ? "team" : "teams"}` : `${count} ${count === 1 ? "student" : "students"}`;
}

function lengthOf(contest: ContestListItem): string {
  return formatDuration(Math.round((new Date(contest.endsAt).getTime() - new Date(contest.startsAt).getTime()) / 60000));
}

const headCell = "px-4 py-2.5 font-medium";

export function ContestTable({ caption, contests, linkTo, showPhase = false, showScoreboard = false }: ContestTableProps) {
  return (
    <div className="relative overflow-x-auto card">
      <table className="w-full min-w-[52rem] text-left text-sm tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="table-head border-b border-rule">
            <th scope="col" className={headCell}>Contest</th>
            {showPhase && <th scope="col" className={headCell}>Status</th>}
            <th scope="col" className={headCell}>Starts</th>
            <th scope="col" className={headCell}>Length</th>
            <th scope="col" className={`${headCell} text-right`}>Problems</th>
            <th scope="col" className={`${headCell} text-right`}>Registered</th>
            <th scope="col" className={headCell}>Registration</th>
            {showScoreboard && (
              <th scope="col" className={headCell}>
                <span className="sr-only">Standings</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {contests.map((contest) => (
            <tr key={contest.id} className="hover:bg-ground/50">
              <td className="px-4 py-3">
                <Link to={linkTo(contest)} className="text-base font-semibold text-ink hover:text-action">
                  {contest.title}
                </Link>
                <span className="mt-0.5 block text-xs text-muted">{modeLabels[contest.mode]}</span>
              </td>
              {showPhase && (
                <td className="px-4 py-3">
                  <PhasePill phase={contest.phase} />
                </td>
              )}
              <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(contest.startsAt)}</td>
              <td className="px-4 py-3 whitespace-nowrap text-muted">{lengthOf(contest)}</td>
              <td className="px-4 py-3 text-right">{contest.problemCount}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">{registered(contest)}</td>
              <td className="px-4 py-3 text-muted">{registrationStatus(contest)}</td>
              {showScoreboard && (
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {(contest.phase === "Running" || contest.phase === "Ended" || contest.phase === "Finalized") && (
                    <Link to={`/contests/${contest.id}/scoreboard`} className="font-medium text-action hover:text-action-strong">
                      {contest.phase === "Finalized" ? "Final standings" : "Scoreboard"}
                    </Link>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
