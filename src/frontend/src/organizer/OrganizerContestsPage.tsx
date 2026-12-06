import { useLocation } from "react-router";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestTable } from "../contests/ContestTable";
import { organizerContestsApi } from "../contests/contestsApi";

export function OrganizerContestsPage() {
  const { state, reload } = useApiData(() => organizerContestsApi.list(), []);
  const saved = (useLocation().state as { saved?: string } | null)?.saved;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Manage contests</h1>
        <ButtonLink to="/organizer/contests/new">Create contest</ButtonLink>
      </div>
      {saved && (
        <div className="mt-4">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      <div className="mt-6">
        {state.status === "loading" && <LoadingState label="Loading contests" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" &&
          (state.data.length === 0 ? (
            <p className="text-muted">No contests yet. Create one to start setting up the schedule.</p>
          ) : (
            <ContestTable
              caption="All contests"
              contests={state.data}
              linkTo={(contest) => `/organizer/contests/${contest.id}`}
              showPhase
            />
          ))}
      </div>
    </section>
  );
}
