import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { contestsApi } from "../contests/contestsApi";
import { SubmissionHistory } from "./SubmissionHistory";

export function ContestSubmissionsPage() {
  const { contestId = "" } = useParams();
  const { state, reload } = useApiData(() => contestsApi.get(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const contest = state.data;

  return (
    <section>
      <Link to={`/contests/${contest.id}`} className="text-sm text-muted hover:text-action">
        {contest.title}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{contest.mode === "Team" ? "Your team's submissions" : "Your submissions"}</h1>
      <SubmissionHistory contestId={contest.id} team={contest.mode === "Team"} />
    </section>
  );
}
