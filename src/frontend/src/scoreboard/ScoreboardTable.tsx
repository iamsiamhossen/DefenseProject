import type { ContestMode } from "../contests/contestsApi";
import { Pill } from "../components/Pill";
import { RankBadge } from "./RankBadge";
import type { ProblemResult, Scoreboard } from "./scoreboardApi";

function tries(count: number): string {
  return count === 1 ? "1 try" : `${count} tries`;
}

const tierTop = "flex h-5 items-center justify-center text-xs font-bold leading-none";
const solvedFill = "bg-success-fill text-white";
const goldFill = "bg-amber-400 text-amber-950";
const tierBottom = "flex h-5 items-center justify-center bg-code px-1.5 text-2xs font-medium whitespace-nowrap text-code-ink tabular-nums";
const block = "mx-auto flex w-16 flex-col overflow-hidden rounded-md shadow-sm";

function ResultCell({ result, firstSolve, goldFirstSolve }: { result: ProblemResult | undefined; firstSolve: boolean; goldFirstSolve: boolean }) {
  if (result?.isSolved) {
    const attempts = result.penalizedAttempts + 1;
    return (
      <td className="px-1 py-2 text-center">
        <span aria-hidden="true" className={block}>
          <span className={`${tierTop} ${firstSolve && goldFirstSolve ? goldFill : solvedFill}`}>{firstSolve ? "★" : "✓"}</span>
          <span className={tierBottom}>
            {attempts} ({result.solvedAtMinute})
          </span>
        </span>
        <span className="sr-only">
          {`Solved at minute ${result.solvedAtMinute} in ${tries(attempts)}${firstSolve ? ", first to solve" : ""}`}
        </span>
      </td>
    );
  }

  if (result && result.penalizedAttempts > 0) {
    return (
      <td className="px-1 py-2 text-center">
        <span aria-hidden="true" className={block}>
          <span className={`${tierTop} bg-danger-fill text-white`}>✕</span>
          <span className={tierBottom}>{result.penalizedAttempts}</span>
        </span>
        <span className="sr-only">{`Not solved, ${tries(result.penalizedAttempts)}`}</span>
      </td>
    );
  }

  return (
    <td className="px-1 py-2 text-center text-muted">
      <span aria-hidden="true">·</span>
      <span className="sr-only">No counted attempts</span>
    </td>
  );
}

export interface ProblemStats {
  solved: number;
  tries: number;
  teamsTried: number;
  firstMinute: number | null;
}

export function problemSolveStats(scoreboard: Scoreboard): Map<string, ProblemStats> {
  return new Map(scoreboard.problems.map((problem) => [problem.id, problemStats(scoreboard, problem.id)]));
}

function problemStats(scoreboard: Scoreboard, problemId: string): ProblemStats {
  let solved = 0;
  let total = 0;
  let teamsTried = 0;
  let firstMinute: number | null = null;
  for (const row of scoreboard.rows) {
    const result = row.problems.find((candidate) => candidate.problemId === problemId);
    if (!result) {
      continue;
    }

    const attempts = result.penalizedAttempts + (result.isSolved ? 1 : 0);
    total += attempts;
    if (attempts > 0) {
      teamsTried += 1;
    }
    if (result.isSolved) {
      solved += 1;
      if (!row.isDisqualified && result.solvedAtMinute !== null && (firstMinute === null || result.solvedAtMinute < firstMinute)) {
        firstMinute = result.solvedAtMinute;
      }
    }
  }

  return { solved, tries: total, teamsTried, firstMinute };
}

export function ScoreboardTable({
  scoreboard,
  mode,
  caption = "Scoreboard",
  goldFirstSolve = false,
}: {
  scoreboard: Scoreboard;
  mode: ContestMode;
  caption?: string;
  goldFirstSolve?: boolean;
}) {
  if (scoreboard.rows.length === 0) {
    return <p className="mt-4 text-muted">{mode === "Team" ? "No teams registered for this contest." : "No students registered for this contest."}</p>;
  }

  const stats = problemSolveStats(scoreboard);
  const stickyRank = "sticky left-0 z-10 w-12 min-w-12";
  const stickyName = "sticky left-12 z-10 min-w-44 border-r border-rule";

  return (
    <>
      <div className="mt-5 relative overflow-x-auto card">
        <table className="w-full border-separate border-spacing-0 text-left tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="text-xs font-semibold text-code-ink">
            <tr>
              <th scope="col" className={`${stickyRank} bg-code px-3 py-2.5 text-right font-medium`}>
                Rank
              </th>
              <th scope="col" className={`${stickyName} border-code-rule bg-code px-3 py-2.5 font-medium`}>
                {mode === "Team" ? "Team" : "Participant"}
              </th>
              <th scope="col" className="bg-code px-2 py-2.5 text-center font-medium">
                Score
              </th>
              {scoreboard.problems.map((problem) => {
                const problemStat = stats.get(problem.id)!;
                return (
                  <th key={problem.id} scope="col" className="min-w-[4.5rem] bg-code px-1 py-2 text-center normal-case" title={problem.title}>
                    <span className="flex flex-col items-center gap-0.5">
                      <span className="text-sm font-bold text-code-strong">{problem.label}</span>
                      <span aria-hidden="true" title="teams solved / teams tried" className="text-xs font-medium text-code-ink/70">
                        {problemStat.solved} / {problemStat.teamsTried}
                      </span>
                    </span>
                    <span className="sr-only">{` ${problem.title}, solved by ${problemStat.solved}, tried by ${problemStat.teamsTried}`}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {scoreboard.rows.map((row, index) => {
              const results = new Map(row.problems.map((result) => [result.problemId, result]));
              const background = row.isMine ? "bg-action-soft" : "bg-surface";
              return (
                <tr key={`${row.rank}-${row.displayName}-${index}`} className={`${background} [&>*]:border-b [&>*]:border-rule last:[&>*]:border-b-0`}>
                  <td className={`${stickyRank} ${background} px-3 py-2 text-right`}>
                    <RankBadge rank={row.rank} medal={scoreboard.phase === "Finalized"} />
                  </td>
                  <th scope="row" className={`${stickyName} ${background} px-3 py-2 font-semibold ${row.isMine ? "text-action" : ""}`}>
                    <span className="block truncate">{row.displayName}</span>
                    {(row.isDisqualified || row.isMine) && (
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-medium">
                        {row.isDisqualified && <Pill tone="danger">Disqualified</Pill>}
                        {row.isMine && <span className="text-action">{mode === "Team" ? "Your team" : "You"}</span>}
                      </span>
                    )}
                  </th>
                  <td className="px-2 py-2 text-center">
                    <span aria-hidden="true" className="block font-bold">{row.solvedCount}</span>
                    <span aria-hidden="true" className="block text-xs text-muted">{row.totalPenalty}</span>
                    <span className="sr-only">{`${row.solvedCount} solved, penalty ${row.totalPenalty}`}</span>
                  </td>
                  {scoreboard.problems.map((problem) => {
                    const result = results.get(problem.id);
                    const firstMinute = stats.get(problem.id)!.firstMinute;
                    return (
                      <ResultCell
                        key={problem.id}
                        result={result}
                        goldFirstSolve={goldFirstSolve}
                        firstSolve={Boolean(result?.isSolved && !row.isDisqualified && firstMinute !== null && result.solvedAtMinute === firstMinute)}
                      />
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Legend goldFirstSolve={goldFirstSolve} />
    </>
  );
}

function Legend({ goldFirstSolve }: { goldFirstSolve: boolean }) {
  const swatch = (top: string, mark: string, bottom: string) => (
    <span aria-hidden="true" className="flex w-12 flex-col overflow-hidden rounded shadow-sm">
      <span className={`flex h-4 items-center justify-center text-2xs font-bold ${top}`}>{mark}</span>
      <span className="flex h-4 items-center justify-center bg-code text-2xs text-code-ink">{bottom}</span>
    </span>
  );

  return (
    <ul aria-label="How to read the scoreboard" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="flex w-12 flex-col items-center leading-tight">
          <span className="font-bold text-ink">3</span>
          <span>187</span>
        </span>
        Solved, then penalty
      </li>
      <li className="flex items-center gap-2">
        {swatch(solvedFill, "✓", "2 (45)")}
        Accepted: tries (minute)
      </li>
      <li className="flex items-center gap-2">
        {swatch(goldFirstSolve ? goldFill : solvedFill, "★", "1 (12)")}
        First to solve
      </li>
      <li className="flex items-center gap-2">
        {swatch("bg-danger-fill text-white", "✕", "3")}
        Tried, not solved
      </li>
    </ul>
  );
}
