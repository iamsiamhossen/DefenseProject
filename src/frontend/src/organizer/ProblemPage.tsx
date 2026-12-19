import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { organizerContestsApi } from "../contests/contestsApi";
import { formatLimits, formatOutputChecking, problemsApi, type ProblemDetail } from "../problems/problemsApi";
import { Statement } from "../statements/Statement";
import { PracticeDetailsSection } from "./PracticeDetailsSection";
import { practiceLibraryId } from "../practice/practiceApi";
import { organizerProblemsPath, problemsEditable, problemsHome } from "./problemOwner";
import { SolutionTestSection } from "./SolutionTestSection";
import { TestCasesSection } from "./TestCasesSection";

export function ProblemPage() {
  const { contestId = practiceLibraryId, problemId = "" } = useParams();
  const saved = (useLocation().state as { saved?: string } | null)?.saved;
  const { state, reload } = useApiData(
    () => Promise.all([organizerContestsApi.get(contestId), problemsApi.get(contestId, problemId)]),
    [contestId, problemId],
  );

  if (state.status === "loading") {
    return <LoadingState label="Loading problem" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Problem not found" />;
  }

  const [{ contest }, problem] = state.data;
  const editable = problemsEditable(contest);
  const home = problemsHome(contest);

  return (
    <section>
      <Link to={home.to} className="text-sm text-muted hover:text-action">
        {home.label}
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight">
          {!contest.isPracticeLibrary && <ProblemBalloon label={problem.label} />}
          {problem.title}
        </h1>
        {editable && (
          <ButtonLink to={`${organizerProblemsPath(contest.id)}/${problem.id}/edit`} variant="secondary">
            Edit problem
          </ButtonLink>
        )}
      </div>
      {saved && (
        <div className="mt-4">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      {!editable && <p className="mt-3 text-muted">This contest has started, so its problems are locked.</p>}

      {problem.type === "Internal" ? <InternalDetails problem={problem} /> : <TophDetails problem={problem} />}

      {problem.type === "Internal" && (
        <>
          {contest.isPracticeLibrary && <PracticeDetailsSection contestId={contest.id} problem={problem} />}
          <TestCasesSection contestId={contest.id} problem={problem} editable={editable} onChanged={reload} />
          <SolutionTestSection contestId={contest.id} problem={problem} />
        </>
      )}

      {editable && <DeleteProblem contestId={contest.id} problemId={problem.id} home={home.to} practice={contest.isPracticeLibrary === true} />}
    </section>
  );
}

function InternalDetails({ problem }: { problem: ProblemDetail }) {
  return (
    <>
      <dl className="mt-6 grid max-w-xl gap-1 card px-4 py-3 sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Type</dt>
        <dd className="font-semibold">Internal</dd>
        <dt className="text-muted">Limits</dt>
        <dd className="font-semibold tabular-nums">{formatLimits(problem)}</dd>
        {problem.outputChecking && (
          <>
            <dt className="text-muted">Output checking</dt>
            <dd className="font-semibold">{formatOutputChecking(problem.outputChecking)}</dd>
          </>
        )}
      </dl>
      <h2 className="mt-8 text-xl font-bold">Statement</h2>
      <Statement text={problem.statement ?? ""} />
    </>
  );
}

function TophDetails({ problem }: { problem: ProblemDetail }) {
  return (
    <>
      <dl className="mt-6 grid max-w-2xl gap-1 card px-4 py-3 sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Type</dt>
        <dd className="font-semibold">Toph reference</dd>
        <dt className="text-muted">Toph problem ID</dt>
        <dd className="font-semibold break-all">{problem.externalProblemId}</dd>
        <dt className="text-muted">Toph problem URL</dt>
        <dd className="font-semibold break-all">{problem.externalProblemUrl}</dd>
      </dl>
      <p className="mt-4 max-w-prose text-muted">
        Participants can't see a statement for this problem yet. CP CHAPTER, KYAU will only show Toph statements once an
        authorized integration is available; until then the participant view stays unavailable.
      </p>
    </>
  );
}

function DeleteProblem({ contestId, problemId, home, practice }: { contestId: string; problemId: string; home: string; practice: boolean }) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await problemsApi.remove(contestId, problemId);
      navigate(home, { state: { saved: "Problem deleted." } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Deleting failed. Try again.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <section aria-labelledby="delete-problem-heading" className="mt-12 max-w-2xl border-t border-rule pt-6">
      <h2 id="delete-problem-heading" className="text-xl font-bold">
        Delete problem
      </h2>
      <p className="mt-2 text-muted">
        Deleting removes the problem and all of its test cases.
        {practice && " A Gym problem can't be deleted once students have submitted to it."}
      </p>
      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {confirming ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="w-full font-semibold">Delete this problem and its test cases?</p>
          <Button busy={deleting} onClick={remove} variant="danger">
            {deleting ? "Deleting…" : "Delete problem"}
          </Button>
          <Button variant="secondary" disabled={deleting} onClick={() => setConfirming(false)}>
            Keep problem
          </Button>
        </div>
      ) : (
        <Button variant="secondary" className="mt-4" onClick={() => setConfirming(true)}>
          Delete…
        </Button>
      )}
    </section>
  );
}
