import { ProblemBalloon } from "../contests/ProblemBalloon";
import type { ProblemResult, Scoreboard } from "../scoreboard/scoreboardApi";
import { ScoreboardTable } from "../scoreboard/ScoreboardTable";

const rejectedAttemptPenalty = 20;

const rules: { title: string; text: string }[] = [
  { title: "Most solved wins", text: "Teams and students are ranked first by how many problems they solved." },
  { title: "Then the lowest penalty", text: "Each solved problem adds the minutes from the contest start until it was accepted." },
  {
    title: `Wrong tries cost ${rejectedAttemptPenalty}`,
    text: `Every rejected attempt before the accepted one adds ${rejectedAttemptPenalty} minutes. Compilation errors and unsolved problems add nothing.`,
  },
  { title: "Ties share a rank", text: "Same solved count and penalty means the same rank, and the next rank is skipped: 1, 1, 3." },
];

const problems = ["A", "B", "C", "D"].map((label) => ({ id: label, label, title: `Problem ${label}` }));

function solved(problemId: string, minute: number, rejected = 0): ProblemResult {
  return { problemId, isSolved: true, penalizedAttempts: rejected, solvedAtMinute: minute };
}

function tried(problemId: string, rejected: number): ProblemResult {
  return { problemId, isSolved: false, penalizedAttempts: rejected, solvedAtMinute: null };
}

function penaltyOf(results: ProblemResult[]): number {
  return results.reduce((sum, r) => sum + (r.isSolved ? r.solvedAtMinute! + r.penalizedAttempts * rejectedAttemptPenalty : 0), 0);
}

const nullPointers = [solved("A", 12, 1), solved("B", 45), tried("C", 2), solved("D", 97, 1)];
const offByOne = [solved("A", 20), solved("C", 58, 2), solved("D", 76)];
const segfaultSquad = [solved("A", 9), solved("B", 89), tried("C", 3)];

const example: Scoreboard = {
  phase: "Finalized",
  startsAt: "2026-01-01T00:00:00Z",
  freezeAt: null,
  isPublicBoardFrozen: false,
  finalizedAt: "2026-01-01T05:00:00Z",
  problems,
  rows: [
    { rank: 1, isDisqualified: false, displayName: "Null Pointers", solvedCount: 3, totalPenalty: penaltyOf(nullPointers), isMine: false, problems: nullPointers },
    { rank: 1, isDisqualified: false, displayName: "Off By One", solvedCount: 3, totalPenalty: penaltyOf(offByOne), isMine: false, problems: offByOne },
    { rank: 3, isDisqualified: false, displayName: "Segfault Squad", solvedCount: 2, totalPenalty: penaltyOf(segfaultSquad), isMine: false, problems: segfaultSquad },
  ],
};

export function StandingsExplainer() {
  return (
    <section aria-labelledby="standings-heading" className="mt-16">
      <h2 id="standings-heading" className="display text-2xl">
        How standings work
      </h2>
      <p className="mt-1 max-w-2xl text-muted">ICPC-style rules, the same on every scoreboard and in the final standings.</p>

      <ol className="mt-6 grid border-y border-rule sm:grid-cols-2 lg:grid-cols-4">
        {rules.map(({ title, text }, index) => (
          <li key={title} className="border-rule py-5 sm:px-5 sm:first:pl-0 max-sm:not-first:border-t sm:max-lg:[&:nth-child(n+3)]:border-t sm:even:border-l lg:not-first:border-l">
            <span aria-hidden="true" className="display text-3xl text-action">
              {index + 1}
            </span>
            <h3 className="mt-2 font-semibold">{title}</h3>
            <p className="mt-1 text-sm text-muted">{text}</p>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <h3 className="font-semibold">A worked example</h3>
          <p className="mt-1 text-sm text-muted">
            Green cells are solved problems, showing the tries it took and the minute it was accepted (a star marks the first team to
            solve it). Red cells are problems tried but not solved.
          </p>
          <ScoreboardTable scoreboard={example} mode="Team" caption="Example standings" />
        </div>
        <PenaltyBreakdown />
      </div>
    </section>
  );
}

function PenaltyBreakdown() {
  const total = penaltyOf(nullPointers);

  return (
    <aside aria-labelledby="breakdown-heading" className="card self-start p-5 lg:mt-[3.25rem]">
      <h3 id="breakdown-heading" className="font-semibold">
        Null Pointers' penalty, step by step
      </h3>
      <ul className="mt-4 space-y-2.5 text-sm tabular-nums">
        {nullPointers.map((result) => (
          <li key={result.problemId} className="flex items-center gap-3">
            <ProblemBalloon label={result.problemId} />
            {result.isSolved ? (
              <>
                <span className="text-muted">
                  {result.solvedAtMinute} min
                  {result.penalizedAttempts > 0 && ` + ${result.penalizedAttempts} × ${rejectedAttemptPenalty}`}
                </span>
                <span className="ml-auto font-mono font-semibold">
                  {result.solvedAtMinute! + result.penalizedAttempts * rejectedAttemptPenalty}
                </span>
              </>
            ) : (
              <>
                <span className="text-muted">Not solved: {result.penalizedAttempts} wrong tries don't count</span>
                <span className="ml-auto font-mono font-semibold text-muted">0</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-center border-t border-rule pt-3 text-sm font-semibold">
        Total penalty
        <span className="ml-auto font-mono text-lg">{total}</span>
      </p>
      <p className="mt-3 text-sm text-muted">
        Off By One also solved 3 with {penaltyOf(offByOne)} minutes, so both teams share rank 1 and Segfault Squad is 3rd, not 2nd.
      </p>
    </aside>
  );
}
