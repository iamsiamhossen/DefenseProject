import type { ContestDetails, ContestMode } from "./contestsApi";

export const wrongAttemptPenaltyMinutes = 20;

export function standardRules(mode: ContestMode, hasFreeze: boolean): string[] {
  return [
    mode === "Team"
      ? "Teams have up to 3 members. Work only with your own team."
      : "You compete alone. Don't work with anyone else.",
    "Problems open when the contest starts. Submissions are accepted only while the contest is running.",
    `Ranking is by problems solved, then by penalty time. A solved problem adds the minutes from the start to its first accepted submission, plus ${wrongAttemptPenaltyMinutes} minutes for each earlier Wrong Answer, Time Limit Exceeded, Memory Limit Exceeded or Runtime Error. Compilation errors and unsolved problems add nothing.`,
    ...(hasFreeze ? ["The scoreboard freezes before the end. Results after the freeze stay hidden until the final standings are published."] : []),
    "Write your own code. Don't share code or solutions, and don't get help from anyone outside the contest.",
    "Write your code in the platform editor; code pasted from outside the site is recorded.",
    "The problem page runs in full screen during the contest. Leaving full screen and switching to another window or app are logged for the organizers.",
    "Ask questions about a problem through Clarifications. Answers to everyone apply to all participants.",
    "Organizers can disqualify a participant who breaks these rules.",
  ];
}

export function ContestRules({ contest }: { contest: Pick<ContestDetails, "mode" | "freezeAt" | "rules"> }) {
  const extra = contest.rules.trim();

  return (
    <section aria-labelledby="contest-rules-heading" className="mt-10 max-w-3xl">
      <h2 id="contest-rules-heading" className="text-base font-semibold">
        Rules
      </h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm marker:text-muted">
        {standardRules(contest.mode, contest.freezeAt !== null).map((rule) => (
          <li key={rule} className="max-w-prose pl-1">
            {rule}
          </li>
        ))}
      </ol>
      {extra && (
        <div className="mt-5 border-l-2 border-action pl-4">
          <h3 className="text-sm font-semibold">For this contest</h3>
          <p className="mt-1 max-w-prose whitespace-pre-line text-sm">{extra}</p>
        </div>
      )}
    </section>
  );
}
