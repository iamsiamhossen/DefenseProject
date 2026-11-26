import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { contestsApi } from "../contests/contestsApi";
import { formatReceivedAt, formatUsage } from "./submissionFormat";
import { SubmissionResult } from "./SubmissionResult";
import { submissionsApi } from "./submissionsApi";

export function SubmissionPage() {
  const { contestId = "", submissionId = "" } = useParams();
  const { state, reload } = useApiData(
    () => Promise.all([contestsApi.get(contestId), submissionsApi.get(contestId, submissionId)]),
    [contestId, submissionId],
  );

  if (state.status === "loading") {
    return <LoadingState label="Loading submission" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Submission not found" />;
  }

  const [contest, { submission, sourceCode }] = state.data;
  const usage = formatUsage(submission.executionTimeMs, submission.memoryKb);
  const details = [
    {
      term: "Problem",
      value: (
        <Link to={`/contests/${contest.id}/problems/${submission.problemId}`} className="inline-flex items-center gap-2 text-action hover:text-action-strong">
          <ProblemBalloon label={submission.problemLabel} />
          {submission.problemTitle}
        </Link>
      ),
    },
    { term: "Result", value: <SubmissionResult submission={submission} /> },
    { term: "Language", value: submission.languageName },
    { term: "Submitted by", value: submission.submittedBy },
    { term: "Received", value: formatReceivedAt(submission.receivedAt) },
    ...(usage ? [{ term: "Time, memory", value: usage }] : []),
  ];

  return (
    <section className="max-w-4xl">
      <Link to={`/contests/${contest.id}/submissions`} className="text-action hover:text-action-strong">
        Submissions for {contest.title}
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Submission</h1>
      <dl className="mt-6 max-w-2xl divide-y divide-rule rounded-md border border-rule bg-surface tabular-nums">
        {details.map((detail) => (
          <div key={detail.term} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr]">
            <dt className="text-muted">{detail.term}</dt>
            <dd className="font-semibold">{detail.value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-8 text-xl font-bold">Source code</h2>
      <pre className="mt-3 max-h-[36rem] overflow-auto rounded-md border border-rule bg-surface px-4 py-3 font-mono text-sm">{sourceCode}</pre>
    </section>
  );
}
