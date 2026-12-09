import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { ClarificationsNotice } from "../clarifications/ClarificationsNotice";
import { isClarificationLive } from "../clarifications/useClarifications";
import { CopyButton } from "../components/CopyButton";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestClock } from "../contests/ContestClock";
import { contestsApi, type ContestDetails } from "../contests/contestsApi";
import { PhasePill } from "../contests/PhasePill";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { participationApi } from "../participation/participationApi";
import { RegistrationStatusNotice } from "../participation/ParticipationPanel";
import { Statement } from "../statements/Statement";
import { SubmissionHistory } from "../submissions/SubmissionHistory";
import { releaseFullscreen } from "../signals/fullscreen";
import { FullscreenGate } from "../signals/FullscreenGate";
import { SubmitPanel } from "../submissions/SubmitPanel";
import { Pill } from "../components/Pill";
import { contestProblemsApi, type ContestProblemSummary, type SampleTestCase } from "./contestProblemsApi";
import { useProblemProgress, type ProblemProgress } from "./problemProgress";
import { formatMemoryLimit, formatTimeLimit } from "./problemsApi";

export function ContestProblemPage() {
  const { contestId = "", problemId = "" } = useParams();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((count) => count + 1), []);
  const { state, reload, replace } = useApiData(
    () => Promise.all([contestsApi.get(contestId), contestProblemsApi.get(contestId, problemId), contestProblemsApi.list(contestId).catch(() => [])]),
    [contestId, problemId],
  );
  const progress = useProblemProgress(contestId, refreshKey);
  const phase = state.status === "ready" ? state.data[0].phase : null;

  useEffect(() => {
    if (phase !== null && phase !== "Running") {
      releaseFullscreen(contestId);
    }
  }, [contestId, phase]);

  if (state.status === "loading") {
    return <LoadingState label="Loading problem" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Problem not found" />;
  }

  const [contest, problem, problems] = state.data;
  const refreshContest = () => contestsApi.get(contest.id).then((next) => replace([next, problem, problems]), () => undefined);

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link to={contest.isPracticeLibrary ? "/practice" : `/contests/${contest.id}/problems`} className="text-sm text-muted hover:text-action print:text-ink">
          {contest.isPracticeLibrary ? "Practice problems" : contest.title}
        </Link>
        {!contest.isPracticeLibrary && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm print:hidden">
            <PhasePill phase={contest.phase} />
            {contest.phase === "Running" && <ContestClock contest={contest} variant="inline" onElapsed={refreshContest} />}
          </div>
        )}
      </div>

      {problems.length > 1 && !contest.isPracticeLibrary && <ProblemTabs contestId={contest.id} problems={problems} currentId={problem.id} progress={progress} />}

      <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
            {!contest.isPracticeLibrary && <ProblemBalloon label={problem.label} />}
            {problem.title}
            {progress.get(problem.id)?.solved && <span className="print:hidden"><Pill tone="success">Solved</Pill></span>}
          </h1>
          <dl className="mt-3 flex flex-wrap gap-2 text-xs">
            {problem.timeLimitMs !== null && <Limit term="Time limit" value={formatTimeLimit(problem.timeLimitMs)} />}
            {problem.memoryLimitKb !== null && <Limit term="Memory limit" value={formatMemoryLimit(problem.memoryLimitKb)} />}
            <Limit term="Input" value="standard input" />
            <Limit term="Output" value="standard output" />
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm print:hidden">
          {contest.phase === "Running" && (
            <Link to={`/contests/${contest.id}/clarifications?problem=${problem.id}`} className="font-medium text-action hover:text-action-strong">
              Ask about this problem
            </Link>
          )}
          {contest.phase !== "Published" && !contest.isPracticeLibrary && (
            <Link to={`/contests/${contest.id}/scoreboard`} className="font-medium text-action hover:text-action-strong">
              Scoreboard
            </Link>
          )}
        </div>
      </div>
      {contest.phase !== "Finalized" && (
        <div className="mt-4 empty:hidden print:hidden">
          <ClarificationsNotice contestId={contest.id} live={isClarificationLive(contest.phase)} quiet={contest.phase === "Running"} />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start print:mt-4 print:block">
        <article aria-labelledby="statement-heading" className="min-w-0 card px-5 py-5 sm:px-6 print:border-0 print:p-0 print:shadow-none">
          <h2 id="statement-heading" className="sr-only">
            Statement
          </h2>
          <Statement text={problem.statement} framed={false} />

          {problem.samples.length > 0 && (
            <section aria-labelledby="samples-heading" className="mt-6 border-t border-rule pt-5 print:break-inside-auto">
              <h2 id="samples-heading" className="text-base font-semibold">
                {problem.samples.length === 1 ? "Sample" : "Samples"}
              </h2>
              <div className="mt-3 space-y-3">
                {problem.samples.map((sample, index) => (
                  <Sample key={sample.position} sample={sample} number={problem.samples.length === 1 ? null : index + 1} />
                ))}
              </div>
            </section>
          )}
        </article>

        <div className="min-w-0 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto lg:rounded-xl print:hidden">
          <Workspace contest={contest} problemId={problem.id} openTestCount={problem.samples.length} onSubmitted={refresh} onJudged={refresh} />
        </div>
      </div>

      <section aria-labelledby="problem-submissions-heading" className="mt-10 print:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="problem-submissions-heading" className="text-base font-semibold">
            {contest.mode === "Team" && contest.phase !== "Finalized" ? "Your team's submissions" : "Your submissions"}
          </h2>
          <Link to={`/contests/${contest.id}/submissions`} className="text-sm font-medium text-action hover:text-action-strong">
            All submissions
          </Link>
        </div>
        <SubmissionHistory contestId={contest.id} problemId={problem.id} refreshKey={refreshKey} team={contest.mode === "Team"} />
      </section>
    </section>
  );
}

function Workspace({
  contest,
  problemId,
  openTestCount,
  onSubmitted,
  onJudged,
}: {
  contest: ContestDetails;
  problemId: string;
  openTestCount: number;
  onSubmitted: () => void;
  onJudged: () => void;
}) {
  if (contest.phase === "Running") {
    return (
      <CompetitorPanel contestId={contest.id}>
        <FullscreenGate contestId={contest.id} />
        <SubmitPanel contestId={contest.id} problemId={problemId} openTestCount={openTestCount} monitored onSubmitted={onSubmitted} onJudged={onJudged} />
      </CompetitorPanel>
    );
  }

  if (contest.phase === "Finalized") {
    return <SubmitPanel contestId={contest.id} problemId={problemId} openTestCount={openTestCount} practice onSubmitted={onSubmitted} onJudged={onJudged} />;
  }

  return (
    <p className="rounded-lg border border-dashed border-rule-strong px-4 py-8 text-center text-muted">
      The contest has ended, so submissions are closed. Practice opens once the final standings are published.
    </p>
  );
}

function ProblemTabs({
  contestId,
  problems,
  currentId,
  progress,
}: {
  contestId: string;
  problems: ContestProblemSummary[];
  currentId: string;
  progress: Map<string, ProblemProgress>;
}) {
  const solvedCount = problems.filter((item) => progress.get(item.id)?.solved).length;

  return (
    <nav aria-label="Problems" className="mt-4 flex items-center gap-3 print:hidden">
      <div className="-mx-1 min-w-0 flex-1 overflow-x-auto px-1 pb-1">
        <ul className="flex w-max gap-1 card p-1">
          {problems.map((item) => {
            const current = item.id === currentId;
            const mine = progress.get(item.id);
            return (
              <li key={item.id}>
                <Link
                  to={`/contests/${contestId}/problems/${item.id}`}
                  aria-current={current ? "page" : undefined}
                  title={item.title}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ${
                    current ? "bg-action-soft text-ink ring-1 ring-action/40" : "text-muted hover:bg-surface-2 hover:text-ink"
                  }`}
                >
                  <ProblemBalloon label={item.label} />
                  <span className="hidden max-w-36 truncate md:inline">{item.title}</span>
                  <span className="sr-only md:hidden">{item.title}</span>
                  {mine?.solved ? (
                    <span role="img" aria-label="Solved" className="inline-flex size-4 items-center justify-center rounded-full bg-success-fill text-white">
                      <svg viewBox="0 0 16 16" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m3 8.5 3 3 7-7" />
                      </svg>
                    </span>
                  ) : (
                    mine && <span role="img" aria-label={`Tried, ${mine.attempts === 1 ? "1 try" : `${mine.attempts} tries`}`} className="size-2 rounded-full bg-danger" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="hidden shrink-0 text-xs text-muted tabular-nums sm:block">
        <span className="font-semibold text-ink">{solvedCount}</span> of {problems.length} solved
      </p>
    </nav>
  );
}

function CompetitorPanel({ contestId, children }: { contestId: string; children: ReactNode }) {
  const { state } = useApiData(() => participationApi.get(contestId), [contestId]);
  if (state.status === "ready" && state.data.status === "Disqualified") {
    return (
      <div className="rounded-lg border border-danger/40 bg-surface p-4">
        <RegistrationStatusNotice participation={state.data} />
      </div>
    );
  }

  return children;
}

function Limit({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-rule bg-surface px-2 py-1">
      <dt className="text-muted">{term}</dt>
      <dd className="font-medium text-ink tabular-nums">{value}</dd>
    </div>
  );
}

function Sample({ sample, number }: { sample: SampleTestCase; number: number | null }) {
  const suffix = number === null ? "" : ` ${number}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:break-inside-avoid">
      <SampleBlock title={`Input${suffix}`} text={sample.input} />
      <SampleBlock title={`Output${suffix}`} text={sample.expectedOutput} />
    </div>
  );
}

function SampleBlock({ title, text }: { title: string; text: string }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border border-code-rule bg-code text-code-ink shadow-[var(--shadow-card)] print:shadow-none">
      <figcaption className="flex items-center justify-between border-b border-code-rule bg-white/5 py-1 pr-1.5 pl-3 text-xs font-medium text-code-ink/75">
        {title}
        <span className="print:hidden">
          <CopyButton text={text} label={`Copy ${title.toLowerCase()}`} />
        </span>
      </figcaption>
      <pre className="relative overflow-x-auto px-3 py-2 font-mono text-sm print:overflow-visible print:whitespace-pre-wrap print:[overflow-wrap:anywhere]">{text}</pre>
    </figure>
  );
}
