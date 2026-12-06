import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { formatDateTime } from "../contests/contestFormat";
import { organizerContestsApi, type ContestDetails, type ContestPhase } from "../contests/contestsApi";
import { scoreboardApi, type OrganizerScoreboard } from "../scoreboard/scoreboardApi";
import { ScoreboardTable } from "../scoreboard/ScoreboardTable";
import { useLiveScoreboard } from "../scoreboard/useLiveScoreboard";

const phaseOf = (data: OrganizerScoreboard) => data.scoreboard.phase;

export function OrganizerScoreboardPage() {
  const { contestId = "" } = useParams();
  const contest = useApiData(() => organizerContestsApi.get(contestId), [contestId]);

  if (contest.state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (contest.state.status === "error") {
    return <LoadFailure error={contest.state.error} onRetry={contest.reload} notFoundTitle="Contest not found" />;
  }

  return (
    <section>
      <Link to={`/organizer/contests/${contestId}`} className="text-sm text-muted hover:text-action">
        {contest.state.data.contest.title}
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Scoreboard</h1>
      <FullScoreboard contest={contest.state.data.contest} />
    </section>
  );
}

function FullScoreboard({ contest }: { contest: ContestDetails }) {
  const { state, reload } = useLiveScoreboard(contest.id, scoreboardApi.getFull, phaseOf);
  const [finalized, setFinalized] = useState(false);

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

  const { scoreboard, unresolvedSubmissions } = state.data;
  if (scoreboard.phase === "Draft" || scoreboard.phase === "Published") {
    return <p className="mt-4 text-muted">The scoreboard opens when the contest starts on {formatDateTime(scoreboard.startsAt)}.</p>;
  }

  return (
    <>
      <p className="mt-2 max-w-2xl text-muted">{organizerNote(scoreboard.phase, scoreboard.isPublicBoardFrozen, scoreboard.freezeAt, scoreboard.finalizedAt)}</p>
      {finalized && (
        <div className="mt-4">
          <Alert tone="success">The final standings are published.</Alert>
        </div>
      )}
      <ScoreboardTable scoreboard={scoreboard} mode={contest.mode} />
      {scoreboard.phase !== "Finalized" && (
        <FinalizePanel
          contest={contest}
          ended={scoreboard.phase === "Ended"}
          unresolvedSubmissions={unresolvedSubmissions}
          onFinalized={() => {
            setFinalized(true);
            reload();
          }}
        />
      )}
    </>
  );
}

function organizerNote(phase: ContestPhase, frozen: boolean, freezeAt: string | null, finalizedAt: string | null): string {
  if (phase === "Finalized") {
    return `Final standings, published ${formatDateTime(finalizedAt!)}. They can no longer change.`;
  }

  const live = "You're seeing every judged submission, refreshed every 30 seconds.";
  if (frozen) {
    return `${live} The public scoreboard has been frozen since ${formatDateTime(freezeAt!)} and stays frozen until you finalize.`;
  }

  return freezeAt ? `${live} The public scoreboard freezes at ${formatDateTime(freezeAt)}.` : live;
}

interface FinalizePanelProps {
  contest: ContestDetails;
  ended: boolean;
  unresolvedSubmissions: number;
  onFinalized: () => void;
}

function FinalizePanel({ contest, ended, unresolvedSubmissions, onFinalized }: FinalizePanelProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finalize() {
    setBusy(true);
    setError(null);
    try {
      await scoreboardApi.finalize(contest.id);
      onFinalized();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Finalizing failed. Try again.");
      setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="finalize-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="finalize-heading" className="text-xl font-bold">
        Final standings
      </h2>
      {!ended && <p className="mt-2 text-muted">You can publish the final standings after the contest ends on {formatDateTime(contest.endsAt)}.</p>}
      {ended && unresolvedSubmissions > 0 && (
        <>
          <p className="mt-2 text-muted">
            {unresolvedSubmissions === 1 ? "1 submission still needs" : `${unresolvedSubmissions} submissions still need`} judging or review.
            Every submission must be judged or cancelled before the final standings can be published.
          </p>
          <ButtonLink to={`/organizer/contests/${contest.id}/submissions`} variant="secondary" className="mt-4">
            Review submissions
          </ButtonLink>
        </>
      )}
      {ended && unresolvedSubmissions === 0 && (
        <>
          <p className="mt-2 text-muted">
            Publishing records each participant's rank, solved count and penalty permanently and shows the full results on the
            public scoreboard.
          </p>
          {error && (
            <div className="mt-4">
              <Alert tone="error">{error}</Alert>
            </div>
          )}
          {confirming ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="w-full font-semibold">Publish the final standings now? They can't be changed afterwards.</p>
              <Button busy={busy} onClick={finalize}>
                {busy ? "Publishing…" : "Publish final standings"}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                Not yet
              </Button>
            </div>
          ) : (
            <Button className="mt-4" onClick={() => setConfirming(true)}>
              Publish final standings…
            </Button>
          )}
        </>
      )}
    </section>
  );
}
