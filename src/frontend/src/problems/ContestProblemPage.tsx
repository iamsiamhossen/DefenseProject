import { useState } from "react";
import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { contestsApi } from "../contests/contestsApi";
import { SubmissionHistory } from "../submissions/SubmissionHistory";
import { SubmitPanel } from "../submissions/SubmitPanel";
import { contestProblemsApi, type SampleTestCase } from "./contestProblemsApi";
import { formatLimits } from "./problemsApi";

export function ContestProblemPage() {
  const { contestId = "", problemId = "" } = useParams();
  const [submissionCount, setSubmissionCount] = useState(0);
  const { state, reload } = useApiData(
    () => Promise.all([contestsApi.get(contestId), contestProblemsApi.get(contestId, problemId)]),
    [contestId, problemId],
  );

  if (state.status === "loading") {
    return <LoadingState label="Loading problem" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Problem not found" />;
  }

  const [contest, problem] = state.data;

  return (
    <section className="max-w-4xl">
      <Link to={`/contests/${contest.id}`} className="text-action hover:text-action-strong">
        {contest.title}
      </Link>
      <h1 className="mt-2 flex items-center gap-3 text-3xl font-bold">
        <ProblemBalloon label={problem.label} />
        {problem.title}
      </h1>
      <p className="mt-2 text-muted tabular-nums">Limits: {formatLimits(problem)}</p>

      <h2 className="mt-8 text-xl font-bold">Statement</h2>
      <div className="mt-3 max-w-prose rounded-md border border-rule bg-surface px-5 py-4 whitespace-pre-wrap">{problem.statement}</div>

      {problem.samples.length > 0 && (
        <>
          <h2 className="mt-8 text-xl font-bold">{problem.samples.length === 1 ? "Sample" : "Samples"}</h2>
          <div className="mt-3 space-y-6">
            {problem.samples.map((sample, index) => (
              <Sample key={sample.position} sample={sample} number={problem.samples.length === 1 ? null : index + 1} />
            ))}
          </div>
        </>
      )}

      {contest.phase === "Running" ? (
        <SubmitPanel contestId={contest.id} problemId={problem.id} onSubmitted={() => setSubmissionCount((count) => count + 1)} />
      ) : (
        <p className="mt-10 border-t border-rule pt-6 text-muted">The contest has ended, so submissions are closed.</p>
      )}

      <section aria-labelledby="problem-submissions-heading" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="problem-submissions-heading" className="text-xl font-bold">
            {contest.mode === "Team" ? "Your team's submissions" : "Your submissions"}
          </h2>
          <Link to={`/contests/${contest.id}/submissions`} className="text-action hover:text-action-strong">
            All submissions
          </Link>
        </div>
        <SubmissionHistory contestId={contest.id} problemId={problem.id} refreshKey={submissionCount} />
      </section>
    </section>
  );
}

function Sample({ sample, number }: { sample: SampleTestCase; number: number | null }) {
  const suffix = number === null ? "" : ` ${number}`;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <SampleBlock title={`Input${suffix}`} text={sample.input} />
      <SampleBlock title={`Output${suffix}`} text={sample.expectedOutput} />
    </div>
  );
}

function SampleBlock({ title, text }: { title: string; text: string }) {
  return (
    <figure>
      <figcaption className="font-semibold">{title}</figcaption>
      <pre className="mt-1 overflow-x-auto rounded-md border border-rule bg-surface px-4 py-3 font-mono text-sm">{text}</pre>
    </figure>
  );
}
