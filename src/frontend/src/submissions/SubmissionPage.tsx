import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { contestsApi } from "../contests/contestsApi";
import { SourceCodePanel } from "./SourceCodePanel";
import { formatReceivedAt, formatUsage } from "./submissionFormat";
import { SubmissionResult } from "./SubmissionResult";
import { submissionsApi } from "./submissionsApi";
import { practiceTag } from "../practice/practiceApi";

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
    { term: "Language", value: submission.languageName },
    { term: "Received", value: formatReceivedAt(submission.receivedAt) },
    ...(usage ? [{ term: "Time, memory", value: usage }] : []),
    ...(contest.mode === "Team" ? [{ term: "Submitted by", value: submission.submittedBy }] : []),
  ];

  return (
    <section>
      <Link to={`/contests/${contest.id}/submissions`} className="text-sm text-muted hover:text-action">
        Submissions for {contest.title}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Submission</h1>
        <span className="sr-only">Result</span>
        <SubmissionResult submission={submission} />
        {submission.isPractice && <span className="text-sm text-muted">{practiceTag(contestId)}, not counted in the standings</span>}
      </div>
      <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3 text-sm tabular-nums">
        {details.map((detail) => (
          <div key={detail.term}>
            <dt className="text-xs text-muted">{detail.term}</dt>
            <dd className="mt-0.5 font-medium">{detail.value}</dd>
          </div>
        ))}
      </dl>
      <SourceCodePanel
        className="mt-8"
        sourceCode={sourceCode}
        hiddenMessage="Source code stays hidden while the contest is running. You can view it again once the contest ends."
      />
    </section>
  );
}
