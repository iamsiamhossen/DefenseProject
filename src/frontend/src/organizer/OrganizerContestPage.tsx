import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestDetailsView } from "../contests/ContestDetailsView";
import { formatDateTime } from "../contests/contestFormat";
import { organizerContestsApi, type OrganizerContest } from "../contests/contestsApi";
import { CopyToGymSection } from "./CopyToGymSection";
import { ProblemsSection } from "./ProblemsSection";
import { ParticipantsSection } from "./ParticipantsSection";

export function OrganizerContestPage() {
  const { contestId = "" } = useParams();
  const saved = (useLocation().state as { saved?: string } | null)?.saved;
  const { state, reload, replace } = useApiData(() => organizerContestsApi.get(contestId), [contestId]);

  if (state.status === "loading") {
    return <LoadingState label="Loading contest" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const { contest, problemCount } = state.data;
  const editable = contest.phase === "Draft" || contest.phase === "Published";

  return (
    <section>
      <Link to="/organizer/contests" className="text-sm text-muted hover:text-action">
        All contests
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">{contest.title}</h1>
        {editable && (
          <ButtonLink to={`/organizer/contests/${contest.id}/edit`} variant="secondary">
            Edit contest
          </ButtonLink>
        )}
      </div>
      {saved && (
        <div className="mt-4">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      <ContestDetailsView
        contest={contest}
        extraDetails={[{ term: "Problems", value: problemCount === 1 ? "1 problem" : `${problemCount} problems` }]}
      />
      <ProblemsSection contestId={contest.id} editable={editable} />
      {contest.phase === "Finalized" && <CopyToGymSection contestId={contest.id} />}
      {contest.phase !== "Draft" && <ParticipantsSection contest={contest} />}
      {contest.phase !== "Draft" && (
        <section aria-labelledby="judging-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
          <h2 id="judging-heading" className="text-xl font-bold">
            {contest.phase === "Published" ? "Clarifications" : "Judging and results"}
          </h2>
          <p className="mt-2 text-muted">
            {contest.phase === "Published"
              ? "Post announcements to registered participants before the contest starts. Questions open when it starts."
              : "Answer clarification questions, review submissions and their judging status, follow the live scoreboard and publish the final standings after the contest ends."}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <ButtonLink to={`/organizer/contests/${contest.id}/clarifications`} variant="secondary">
              Clarifications
            </ButtonLink>
            {contest.phase !== "Published" && (
              <>
                {(contest.phase === "Running" || contest.phase === "Ended") && (
                  <ButtonLink to={`/organizer/contests/${contest.id}/live`}>Live dashboard</ButtonLink>
                )}
                <ButtonLink to={`/organizer/contests/${contest.id}/submissions`} variant="secondary">
                  Review submissions
                </ButtonLink>
                <ButtonLink to={`/organizer/contests/${contest.id}/scoreboard`} variant="secondary">
                  Scoreboard
                </ButtonLink>
              </>
            )}
          </div>
        </section>
      )}
      {contest.phase === "Draft" && <PublishPanel contestId={contest.id} onPublished={replace} />}
      {contest.phase === "Published" &&
        (Date.now() < Date.parse(contest.registrationOpensAt) ? (
          <UnpublishPanel contestId={contest.id} onUnpublished={replace} />
        ) : (
          <UnpublishClosedNote registrationOpensAt={contest.registrationOpensAt} />
        ))}
      {contest.phase === "Draft" && <DeletePanel contestId={contest.id} title={contest.title} />}
    </section>
  );
}

function PublishPanel({ contestId, onPublished }: { contestId: string; onPublished: (contest: OrganizerContest) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      onPublished(await organizerContestsApi.publish(contestId));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Publishing failed. Try again.");
      setConfirming(false);
      setPublishing(false);
    }
  }

  return (
    <section aria-labelledby="publish-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="publish-heading" className="text-xl font-bold">
        Publish
      </h2>
      <p className="mt-2 text-muted">
        Publishing makes the contest visible to everyone and opens registration on schedule. It needs at least one problem,
        and every internal problem needs a hidden test case.
      </p>
      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {confirming ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="w-full font-semibold">Publish this contest now?</p>
          <Button busy={publishing} onClick={publish}>
            {publishing ? "Publishing…" : "Publish contest"}
          </Button>
          <Button variant="secondary" disabled={publishing} onClick={() => setConfirming(false)}>
            Keep as draft
          </Button>
        </div>
      ) : (
        <Button className="mt-4" onClick={() => setConfirming(true)}>
          Publish…
        </Button>
      )}
    </section>
  );
}

function UnpublishPanel({ contestId, onUnpublished }: { contestId: string; onUnpublished: (contest: OrganizerContest) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function unpublish() {
    setBusy(true);
    setError(null);
    try {
      onUnpublished(await organizerContestsApi.unpublish(contestId));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Unpublishing failed. Try again.");
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="unpublish-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="unpublish-heading" className="text-xl font-bold">
        Unpublish
      </h2>
      <p className="mt-2 text-muted">
        Registration hasn't opened yet, so you can take this contest back to a draft. It disappears from the public contest list
        until you publish it again.
      </p>
      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4">
        <ConfirmAction
          label="Unpublish…"
          question="Take this contest back to a draft?"
          confirmLabel="Unpublish contest"
          cancelLabel="Keep it published"
          busy={busy}
          onConfirm={unpublish}
        />
      </div>
    </section>
  );
}

function UnpublishClosedNote({ registrationOpensAt }: { registrationOpensAt: string }) {
  return (
    <section aria-labelledby="unpublish-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="unpublish-heading" className="text-xl font-bold">
        Unpublish
      </h2>
      <p className="mt-2 text-muted">
        Registration opened {formatDateTime(registrationOpensAt)}, so this contest can no longer go back to a draft. Students may
        already have registered.
      </p>
    </section>
  );
}

function DeletePanel({ contestId, title }: { contestId: string; title: string }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await organizerContestsApi.remove(contestId);
      navigate("/organizer/contests", { state: { saved: `${title} is deleted.` } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Deleting failed. Try again.");
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="delete-heading" className="mt-10 max-w-2xl border-t border-rule pt-6">
      <h2 id="delete-heading" className="text-xl font-bold text-danger">
        Delete contest
      </h2>
      <p className="mt-2 text-muted">Deletes this draft with its problems and test cases. This can't be undone.</p>
      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4">
        <ConfirmAction
          label="Delete…"
          question={`Delete ${title} with its problems and test cases?`}
          confirmLabel="Delete contest"
          cancelLabel="Keep contest"
          busy={busy}
          onConfirm={remove}
        />
      </div>
    </section>
  );
}
