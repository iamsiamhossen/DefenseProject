import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ParticipationPanel } from "../participation/ParticipationPanel";
import { ContestArenaHeader, hasStarted } from "./ContestArenaHeader";
import { ContestClock, RegistrationClock } from "./ContestClock";
import { ContestDetailsView } from "./ContestDetailsView";
import { ContestRules } from "./ContestRules";
import { formatDuration, modeLabels } from "./contestFormat";
import { contestsApi } from "./contestsApi";
import { PhasePill } from "./PhasePill";

export function ContestDetailsPage() {
  const { contestId = "" } = useParams();
  const { state, reload, replace } = useApiData(() => contestsApi.get(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const contest = state.data;
  const started = hasStarted(contest.phase);
  const refresh = () => contestsApi.get(contest.id).then(replace, () => undefined);

  return (
    <section>
      {started ? (
        <ContestArenaHeader contest={contest} onElapsed={refresh} />
      ) : (
        <>
          <Link to="/contests" className="text-sm text-muted hover:text-action">
            All contests
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{contest.title}</h1>
            <PhasePill phase={contest.phase} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {modeLabels[contest.mode]}, {formatDuration(contest.durationMinutes)}
          </p>
        </>
      )}
      {contest.phase === "Published" && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <RegistrationClock contest={contest} onChanged={refresh} />
          <ContestClock contest={contest} variant="bar" onElapsed={refresh} />
        </div>
      )}
      <ParticipationPanel contest={contest} withProblems={!started} />
      <div className="mt-10 grid max-w-3xl gap-10 lg:max-w-none lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <ContestRules contest={contest} />
        <section aria-labelledby="contest-details-heading">
          <h2 id="contest-details-heading" className="text-base font-semibold">
            About this contest
          </h2>
          <ContestDetailsView contest={contest} showRegistrationStatus={contest.phase !== "Published"} />
        </section>
      </div>
    </section>
  );
}
