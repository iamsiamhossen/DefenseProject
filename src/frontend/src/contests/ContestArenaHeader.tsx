import { Link, NavLink } from "react-router";
import { ContestClock } from "./ContestClock";
import type { ContestDetails, ContestPhase } from "./contestsApi";
import { PhasePill } from "./PhasePill";

export function hasStarted(phase: ContestPhase): boolean {
  return phase === "Running" || phase === "Ended" || phase === "Finalized";
}

export function contestEntryPath(contest: { id: string; phase: ContestPhase }): string {
  return contest.phase === "Running" ? `/contests/${contest.id}/problems` : `/contests/${contest.id}`;
}

export function ContestArenaHeader({ contest, onElapsed }: { contest: ContestDetails; onElapsed?: () => void }) {
  const tabs = [
    { to: `/contests/${contest.id}/problems`, label: "Problems" },
    { to: `/contests/${contest.id}/scoreboard`, label: contest.phase === "Finalized" ? "Final standings" : "Standings" },
    { to: `/contests/${contest.id}`, label: "Overview" },
  ];

  return (
    <header>
      <Link to="/contests" className="text-sm text-muted hover:text-action">
        All contests
      </Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{contest.title}</h1>
          <PhasePill phase={contest.phase} />
        </div>
        {contest.phase === "Running" && (
          <p className="text-sm">
            <ContestClock contest={contest} variant="inline" onElapsed={onElapsed} />
          </p>
        )}
      </div>
      <nav aria-label="Contest" className="mt-4 flex gap-1 overflow-x-auto border-b border-rule">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end
            className={({ isActive }) =>
              `-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? "border-action text-ink" : "border-transparent text-muted hover:text-ink"
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
