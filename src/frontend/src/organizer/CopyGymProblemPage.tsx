import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { StatusPage } from "../components/StatusPage";
import { TextField } from "../components/TextField";
import { organizerContestsApi, type ContestDetails } from "../contests/contestsApi";
import { fieldLimits } from "../fieldLimits";
import { practiceLibraryId } from "../practice/practiceApi";
import { formatLimits, problemsApi, type ProblemSummary } from "../problems/problemsApi";
import { Breadcrumb } from "./ProblemFormPage";
import { problemsEditable } from "./problemOwner";

export function nextFreeLabel(used: string[]): string {
  const taken = new Set(used.map((label) => label.toUpperCase()));
  return [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((letter) => !taken.has(letter)) ?? "";
}

export function CopyGymProblemPage() {
  const { contestId = "" } = useParams();
  const { state, reload } = useApiData(
    () => Promise.all([organizerContestsApi.get(contestId), problemsApi.list(contestId), problemsApi.list(practiceLibraryId)]),
    [contestId],
  );

  if (state.status === "loading") {
    return <LoadingState label="Loading Gym problems" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Contest not found" />;
  }

  const [{ contest }, contestProblems, gymProblems] = state.data;
  if (!problemsEditable(contest)) {
    return <StatusPage title="Problems can no longer be changed" message="A contest's problems are locked once it starts." />;
  }

  return (
    <CopyForm
      contest={contest}
      defaultLabel={nextFreeLabel(contestProblems.map((problem) => problem.label))}
      gymProblems={gymProblems.filter((problem) => problem.type === "Internal")}
    />
  );
}

function CopyForm({ contest, defaultLabel, gymProblems }: { contest: ContestDetails; defaultLabel: string; gymProblems: ProblemSummary[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [label, setLabel] = useState(defaultLabel);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const search = query.trim().toLowerCase();
  const shown = gymProblems.filter((problem) => !search || problem.title.toLowerCase().includes(search) || problem.label.toLowerCase() === search);
  const selected = gymProblems.find((problem) => problem.id === selectedId) ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      setError("Choose a Gym problem to add.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const copy = await problemsApi.copyFromGym(contest.id, selected.id, label);
      navigate(`/organizer/contests/${contest.id}/problems/${copy.id}`, { state: { saved: "Problem copied from the Gym." } });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Copying failed. Try again.");
      const { "": formErrors, ...byField } = apiError.fieldErrors;
      setFieldErrors(byField);
      setError(formErrors?.join(" ") ?? (Object.keys(byField).length > 0 ? null : apiError.message));
      setSubmitting(false);
    }
  }

  return (
    <section className="max-w-4xl">
      <Breadcrumb contest={contest} existing={null} />
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Add a problem from the Gym</h1>
      <div className="mt-6 space-y-3">
        <Alert tone="notice">
          <p className="font-semibold">Gym problems are public.</p>
          <p className="mt-0.5">
            Students may have already seen or solved this problem, so it suits warm-up and practice rounds better than rated contests. The contest
            gets its own copy of the statement, limits, samples, hidden tests and output checking. Later edits to either one don't change the other.
          </p>
        </Alert>
        {error && <Alert tone="error">{error}</Alert>}
      </div>

      {gymProblems.length === 0 ? (
        <p className="mt-6 rounded-md empty-state px-4 py-8 text-center text-muted">The Gym has no problems yet.</p>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="mt-6">
          <TextField
            label="Search the Gym"
            type="search"
            className="max-w-sm"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <fieldset className="mt-4">
            <legend className="sr-only">Gym problem</legend>
            {shown.length === 0 ? (
              <p className="rounded-md empty-state px-4 py-8 text-center text-muted">No Gym problems match your search.</p>
            ) : (
              <ul className="divide-y divide-rule card">
                {shown.map((problem) => (
                  <li key={problem.id}>
                    <label
                      className={`flex cursor-pointer items-center gap-3 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-action ${problem.id === selectedId ? "bg-action/8" : "hover:bg-surface-2"}`}
                    >
                      <input
                        type="radio"
                        name="gym-problem"
                        value={problem.id}
                        checked={problem.id === selectedId}
                        onChange={() => setSelectedId(problem.id)}
                        className="size-4 shrink-0 accent-action"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{problem.title}</span>
                        <span className="block text-xs text-muted tabular-nums">
                          {problem.label} · {formatLimits(problem)} · {problem.sampleCount} sample, {problem.hiddenCount} hidden
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
          <div className="mt-6 flex flex-wrap items-end gap-3">
            <TextField
              label="Label in this contest"
              hint="For example A"
              required
              className="w-40"
              maxLength={fieldLimits.problemLabel}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              errors={fieldErrors.label}
            />
            <Button type="submit" busy={submitting}>
              {submitting ? "Copying…" : "Copy into contest"}
            </Button>
            <ButtonLink to={`/organizer/contests/${contest.id}`} variant="secondary">
              Cancel
            </ButtonLink>
          </div>
        </form>
      )}
    </section>
  );
}
