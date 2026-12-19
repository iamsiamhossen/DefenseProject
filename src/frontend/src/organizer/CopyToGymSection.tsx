import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ProblemBalloon } from "../contests/ProblemBalloon";
import { practiceLibraryId } from "../practice/practiceApi";
import { formatLimits, problemsApi, type GymCopy, type ProblemSummary } from "../problems/problemsApi";

export function CopyToGymSection({ contestId }: { contestId: string }) {
  const { state, reload } = useApiData(() => Promise.all([problemsApi.list(contestId), problemsApi.list(practiceLibraryId)]), [contestId]);
  const [copied, setCopied] = useState<GymCopy[]>([]);

  return (
    <section aria-labelledby="copy-to-gym-heading" className="mt-10 max-w-3xl border-t border-rule pt-6">
      <h2 id="copy-to-gym-heading" className="text-xl font-bold">
        Copy to the Gym
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        Contest problems don't appear in the Gym on their own. Choose the ones to add: each becomes a separate Gym problem with its own
        statement, limits, samples, hidden tests and output checking.
      </p>
      {copied.length > 0 && (
        <div className="mt-4">
          <Alert tone="success">
            Copied to the Gym: {copied.map((problem) => `${problem.title} (${problem.label})`).join(", ")}.{" "}
            <Link to="/gym" className="font-medium text-action hover:text-action-strong">
              Open the Gym
            </Link>
          </Alert>
        </div>
      )}
      <div className="mt-4">
        {state.status === "loading" && <LoadingState label="Loading problems" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" && (
          <CopyForm
            contestId={contestId}
            problems={state.data[0]}
            gymProblems={state.data[1]}
            onCopied={(copies) => {
              setCopied(copies);
              reload();
            }}
            onCopying={() => setCopied([])}
          />
        )}
      </div>
    </section>
  );
}

interface CopyFormProps {
  contestId: string;
  problems: ProblemSummary[];
  gymProblems: ProblemSummary[];
  onCopied: (copies: GymCopy[]) => void;
  onCopying: () => void;
}

function CopyForm({ contestId, problems, gymProblems, onCopied, onCopying }: CopyFormProps) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const internal = problems.filter((problem) => problem.type === "Internal");
  const skipped = problems.length - internal.length;
  const gymTitles = new Set(gymProblems.map((problem) => problem.title.trim().toLowerCase()));

  function toggle(problemId: string) {
    setChosen((current) => (current.includes(problemId) ? current.filter((id) => id !== problemId) : [...current, problemId]));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (chosen.length === 0) {
      setError("Choose at least one problem to copy.");
      return;
    }

    setCopying(true);
    setError(null);
    onCopying();
    try {
      const copies = await problemsApi.copyToGym(contestId, chosen);
      setChosen([]);
      onCopied(copies);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Copying failed. Try again.");
    } finally {
      setCopying(false);
    }
  }

  if (internal.length === 0) {
    return <p className="text-muted">This contest has no internal problems to copy. Toph problems can't be copied into the Gym.</p>;
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <fieldset>
        <legend className="sr-only">Problems to copy</legend>
        <ul className="divide-y divide-rule card">
          {internal.map((problem) => (
            <li key={problem.id}>
              <label
                className={`flex cursor-pointer items-center gap-3 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-action ${chosen.includes(problem.id) ? "bg-action/8" : "hover:bg-surface-2"}`}
              >
                <input
                  type="checkbox"
                  checked={chosen.includes(problem.id)}
                  onChange={() => toggle(problem.id)}
                  className="size-4 shrink-0 accent-action"
                />
                <ProblemBalloon label={problem.label} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{problem.title}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {formatLimits(problem)} · {problem.sampleCount} sample, {problem.hiddenCount} hidden
                    {gymTitles.has(problem.title.trim().toLowerCase()) && <span className="text-verdict-limit"> · A Gym problem already has this title</span>}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {skipped > 0 && <p className="text-sm text-muted">Toph problems can't be copied into the Gym, so they aren't listed.</p>}
      <Button type="submit" busy={copying}>
        {copying ? "Copying…" : chosen.length > 1 ? `Copy ${chosen.length} problems to the Gym` : "Copy to the Gym"}
      </Button>
    </form>
  );
}
