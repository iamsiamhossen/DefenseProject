import { Link, useParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestArenaHeader, hasStarted } from "../contests/ContestArenaHeader";
import { formatDateTime } from "../contests/contestFormat";
import { contestsApi, type ContestMode } from "../contests/contestsApi";
import { scoreboardApi, type Scoreboard } from "./scoreboardApi";
import { ScoreboardTable } from "./ScoreboardTable";
import { useLiveScoreboard } from "./useLiveScoreboard";

const phaseOf = (scoreboard: Scoreboard) => scoreboard.phase;

export function publicScoreboardNote(scoreboard: Scoreboard): string {
  if (scoreboard.phase === "Finalized") {
    return `Final standings, published ${formatDateTime(scoreboard.finalizedAt!)}.`;
  }

  if (scoreboard.isPublicBoardFrozen) {
    return `The scoreboard froze at ${formatDateTime(scoreboard.freezeAt!)}. Results of submissions made after that stay hidden until the final standings are published.`;
  }

  if (scoreboard.phase === "Ended") {
    return "The contest has ended. These results become final when the organizers publish the final standings.";
  }

  return scoreboard.freezeAt
    ? `Live results, refreshed every 30 seconds. The scoreboard freezes at ${formatDateTime(scoreboard.freezeAt)}.`
    : "Live results, refreshed every 30 seconds.";
}

export function ScoreboardPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => contestsApi.get(contestId), [contestId]);

  if (contest.state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  const details = contest.state.data;
  if (!hasStarted(details.phase)) {
    return (
      <section>
        <Link to={`/contests/${details.id}`} className="text-sm text-muted hover:text-action">
          {details.title}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Standings</h1>
        <PublicScoreboard contestId={details.id} mode={details.mode} />
      </section>
    );
  }

  const refresh = () => contestsApi.get(details.id).then(contest.replace, () => undefined);
  return (
    <section>
      <ContestArenaHeader contest={details} onElapsed={refresh} />
      <div className="mt-4">
        <PublicScoreboard contestId={details.id} mode={details.mode} />
      </div>
    </section>
  );
}

function PublicScoreboard({ contestId, mode }: { contestId: string; mode: ContestMode }) {
  const { state, reload } = useLiveScoreboard(contestId, scoreboardApi.get, phaseOf);

  if (state.status === "loading") {
    return <LoadingState label="Loading scoreboard" />;
  }

  if (state.status === "error") {
    return (
      <div className="mt-4">
        <LoadFailure error={state.error} onRetry={reload} />
      </div>
    );
  }

  const scoreboard = state.data;
  if (scoreboard.phase === "Published") {
    return <p className="mt-4 text-muted">The scoreboard opens when the contest starts on {formatDateTime(scoreboard.startsAt)}.</p>;
  }

  return (
    <>
      <p className="mt-1 max-w-2xl text-sm text-muted">{publicScoreboardNote(scoreboard)}</p>
      <ScoreboardTable scoreboard={scoreboard} mode={mode} />
    </>
  );
}
