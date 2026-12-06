import type { ReactNode } from "react";
import { Navigate, useLocation, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { ClarificationsNotice } from "../clarifications/ClarificationsNotice";
import { isClarificationLive } from "../clarifications/useClarifications";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestArenaHeader, hasStarted } from "../contests/ContestArenaHeader";
import { contestsApi, type ContestDetails } from "../contests/contestsApi";
import { participationApi } from "../participation/participationApi";
import { ContestProblemsSection } from "./ContestProblemsSection";

export function ContestProblemsPage() {
  const { contestId = "" } = useParams();
  const { state, reload, replace } = useApiData(() => contestsApi.get(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const contest = state.data;
  if (!hasStarted(contest.phase)) {
    return <Navigate to={`/contests/${contest.id}`} replace />;
  }

  const refresh = () => contestsApi.get(contest.id).then(replace, () => undefined);
  return (
    <section>
      <ContestArenaHeader contest={contest} onElapsed={refresh} />
      <ProblemsForViewer contest={contest} />
    </section>
  );
}

function ProblemsForViewer({ contest }: { contest: ContestDetails }) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === "anonymous") {
    return (
      <Note text="Sign in with your student account to see this contest's problems.">
        <ButtonLink to={`/sign-in?returnTo=${encodeURIComponent(location.pathname)}`} className="mt-4">
          Sign in
        </ButtonLink>
      </Note>
    );
  }

  if (state.status !== "authenticated") {
    return null;
  }

  if (!state.user.roles.includes("Student")) {
    return (
      <Note text="Organizers manage this contest's problems from the organizer contest page.">
        <ButtonLink to={`/organizer/contests/${contest.id}`} variant="secondary" className="mt-4">
          Open organizer contest page
        </ButtonLink>
      </Note>
    );
  }

  return <StudentProblems contest={contest} />;
}

function StudentProblems({ contest }: { contest: ContestDetails }) {
  const { state, reload } = useApiData(() => participationApi.get(contest.id), [contest.id]);

  if (state.status === "loading") {
    return <LoadingState label="Loading your participation" />;
  }

  if (state.status === "error") {
    return (
      <div className="mt-6">
        <LoadFailure error={state.error} onRetry={reload} />
      </div>
    );
  }

  const participating = state.data.kind !== "None" && state.data.status !== "Withdrawn";
  if (!participating && contest.phase !== "Finalized") {
    return <Note text="You aren't registered for this contest, so its problems open for practice once the final standings are published." />;
  }

  return (
    <>
      {participating && (
        <div className="mt-6">
          <ClarificationsNotice contestId={contest.id} live={isClarificationLive(contest.phase)} />
        </div>
      )}
      <ContestProblemsSection contest={contest} />
    </>
  );
}

function Note({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="mt-8 max-w-xl">
      <p className="text-muted">{text}</p>
      {children}
    </div>
  );
}
