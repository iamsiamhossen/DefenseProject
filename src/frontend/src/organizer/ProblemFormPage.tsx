import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, type FieldErrors } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { StatusPage } from "../components/StatusPage";
import { TextField } from "../components/TextField";
import { organizerContestsApi, type ContestDetails } from "../contests/contestsApi";
import { practiceLibraryId } from "../practice/practiceApi";
import { assignedByServer, organizerProblemsPath, problemsEditable, problemsHome, requiresHiddenTestCase } from "./problemOwner";
import { StatementFields, StatementPreview } from "./StatementEditor";
import { TestDataField } from "./TestDataField";
import { composeStatement, emptySections, parseStatement, type StatementSections } from "./statementSections";
import { fieldLimits, hiddenTestTextErrors, problemLimits } from "../fieldLimits";
import { problemsApi, type OutputChecking, type ProblemDetail, type ProblemType } from "../problems/problemsApi";

export function ProblemFormPage() {
  const { contestId = practiceLibraryId, problemId, type } = useParams();
  const { state, reload } = useApiData(
    () => Promise.all([organizerContestsApi.get(contestId), problemId ? problemsApi.get(contestId, problemId) : Promise.resolve(null)]),
    [contestId, problemId],
  );

  if (state.status === "loading") {
    return <LoadingState label="Loading" />;
  }

  if (state.status === "error") {
    return <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Not found" />;
  }

  const [{ contest }, existing] = state.data;
  if (!problemsEditable(contest)) {
    return <StatusPage title="Problems can no longer be changed" message="A contest's problems are locked once it starts." />;
  }

  const problemType: ProblemType = existing?.type ?? (type === "toph" ? "Toph" : "Internal");
  return problemType === "Internal" ? (
    <InternalProblemForm contest={contest} existing={existing} />
  ) : (
    <TophProblemForm contest={contest} existing={existing} />
  );
}

interface FormProps {
  contest: ContestDetails;
  existing: ProblemDetail | null;
}

function useProblemSubmit(contest: ContestDetails) {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function submit(save: () => Promise<ProblemDetail>, message: string) {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const saved = await save();
      navigate(`${organizerProblemsPath(contest.id)}/${saved.id}`, { state: { saved: message } });
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Saving failed. Try again.");
      const { "": formErrors, ...byField } = apiError.fieldErrors;
      setFieldErrors(byField);
      setError(formErrors?.join(" ") ?? (Object.keys(byField).length > 0 ? null : apiError.message));
      setSubmitting(false);
    }
  }

  return { submit, submitting, error, fieldErrors };
}

function InternalProblemForm({ contest, existing }: FormProps) {
  const [values, setValues] = useState({
    label: existing?.label ?? (contest.isPracticeLibrary ? assignedByServer : ""),
    title: existing?.title ?? "",
    timeLimitMs: String(existing?.timeLimitMs ?? 1000),
    memoryMb: String((existing?.memoryLimitKb ?? 262_144) / 1024),
    hiddenInput: "",
    hiddenOutput: "",
  });
  const [checking, setChecking] = useState<CheckingValues>(() => checkingValues(existing?.outputChecking));
  const [sections, setSections] = useState<StatementSections>(() => (existing?.statement ? parseStatement(existing.statement) : emptySections));
  const needsHiddenCase = !existing && requiresHiddenTestCase(contest);
  const [addHiddenCase, setAddHiddenCase] = useState(needsHiddenCase);
  const { submit, submitting, error, fieldErrors } = useProblemSubmit(contest);

  const update = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  const [sizeErrors, setSizeErrors] = useState<FieldErrors>({});
  const [warnings, setWarnings] = useState<string[]>([]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(false);
  }

  function save(confirmed: boolean) {
    const inputSize = addHiddenCase ? hiddenTestTextErrors(values.hiddenInput) : undefined;
    const outputSize = addHiddenCase ? hiddenTestTextErrors(values.hiddenOutput) : undefined;
    const absoluteTolerance = parseTolerance(checking.floatAbsoluteTolerance);
    const relativeTolerance = parseTolerance(checking.floatRelativeTolerance);
    setSizeErrors({
      ...(inputSize ? { input: inputSize } : {}),
      ...(outputSize ? { output: outputSize } : {}),
      ...(absoluteTolerance === undefined ? { absoluteTolerance: [toleranceError] } : {}),
      ...(relativeTolerance === undefined ? { relativeTolerance: [toleranceError] } : {}),
    });
    if (inputSize || outputSize || absoluteTolerance === undefined || relativeTolerance === undefined) {
      setWarnings([]);
      return;
    }

    const missing = statementWarnings({
      hasSample: existing?.testCases.some((test) => test.isSample) ?? false,
      hasHidden: existing ? existing.testCases.some((test) => !test.isSample) : addHiddenCase,
      adding: !existing,
      constraints: sections.constraints,
      timeLimit: values.timeLimitMs,
      memoryLimit: values.memoryMb,
    });
    if (!confirmed && missing.length > 0) {
      setWarnings(missing);
      return;
    }

    setWarnings([]);
    const input = {
      label: values.label,
      title: values.title,
      statement: composeStatement(sections),
      timeLimitMs: Number.parseInt(values.timeLimitMs, 10) || 0,
      memoryLimitKb: Math.round((Number.parseFloat(values.memoryMb) || 0) * 1024),
      outputChecking: {
        caseSensitive: checking.caseSensitive,
        spaceChangeSensitive: checking.spaceChangeSensitive,
        floatAbsoluteTolerance: absoluteTolerance,
        floatRelativeTolerance: relativeTolerance,
      },
    };
    void submit(
      () =>
        existing
          ? problemsApi.updateInternal(contest.id, existing.id, input)
          : problemsApi.createInternal(
              contest.id,
              input,
              addHiddenCase ? [{ input: values.hiddenInput, expectedOutput: values.hiddenOutput, isSample: false }] : [],
            ),
      existing ? "Problem saved." : "Problem added.",
    );
  }

  return (
    <ProblemFormLayout contest={contest} existing={existing} title={existing ? "Edit internal problem" : "Add internal problem"} error={error}>
      <form noValidate onSubmit={handleSubmit} className="mt-6">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <LabelAndTitle values={values} update={update} fieldErrors={fieldErrors} showLabel={!contest.isPracticeLibrary} />
            <StatementFields sections={sections} onChange={setSections} errors={fieldErrors.statement} />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Time limit (ms)"
                hint={`${problemLimits.minimumTimeLimitMs.toLocaleString()} to ${problemLimits.maximumTimeLimitMs.toLocaleString()} ms`}
                type="number"
                inputMode="numeric"
                min={problemLimits.minimumTimeLimitMs}
                max={problemLimits.maximumTimeLimitMs}
                step={100}
                required
                value={values.timeLimitMs}
                onChange={update("timeLimitMs")}
                errors={fieldErrors.timeLimitMs}
              />
              <TextField
                label="Memory limit (MB)"
                hint={`${problemLimits.minimumMemoryMb} to ${problemLimits.maximumMemoryMb} MB`}
                type="number"
                inputMode="numeric"
                min={problemLimits.minimumMemoryMb}
                max={problemLimits.maximumMemoryMb}
                required
                value={values.memoryMb}
                onChange={update("memoryMb")}
                errors={fieldErrors.memoryLimitKb}
              />
            </div>
            <fieldset>
              <legend className="text-xl font-bold">Output checking</legend>
              <p className="mt-1 text-sm text-muted">
                Output is compared token by token. By default, letter case and the amount of whitespace are ignored.
              </p>
              <div className="mt-3 space-y-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checking.caseSensitive}
                    onChange={(event) => setChecking((current) => ({ ...current, caseSensitive: event.target.checked }))}
                    className="size-4 accent-action"
                  />
                  Case-sensitive
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checking.spaceChangeSensitive}
                    onChange={(event) => setChecking((current) => ({ ...current, spaceChangeSensitive: event.target.checked }))}
                    className="size-4 accent-action"
                  />
                  Whitespace-sensitive (spaces and line breaks must match exactly)
                </label>
              </div>
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <TextField
                  label="Absolute float tolerance"
                  hint="For example 1e-6"
                  optional
                  inputMode="decimal"
                  value={checking.floatAbsoluteTolerance}
                  onChange={(event) => setChecking((current) => ({ ...current, floatAbsoluteTolerance: event.target.value }))}
                  errors={sizeErrors.absoluteTolerance ?? fieldErrors["outputChecking.FloatAbsoluteTolerance"]}
                />
                <TextField
                  label="Relative float tolerance"
                  hint="For example 1e-6"
                  optional
                  inputMode="decimal"
                  value={checking.floatRelativeTolerance}
                  onChange={(event) => setChecking((current) => ({ ...current, floatRelativeTolerance: event.target.value }))}
                  errors={sizeErrors.relativeTolerance ?? fieldErrors["outputChecking.FloatRelativeTolerance"]}
                />
              </div>
              <p className="mt-2 text-sm text-muted">
                With a tolerance set, a number is accepted if it is within either tolerance, in any number format (0.0314 matches 3.14e-2).
              </p>
            </fieldset>
            {!existing && (
              <fieldset>
                <legend className="text-xl font-bold">First hidden test case</legend>
                {needsHiddenCase ? (
                  <p className="mt-1 text-sm text-muted">
                    {contest.isPracticeLibrary
                      ? "Practice problems are judged on hidden test cases, so a new one must start with one."
                      : "This contest is published, so a new problem must start with a hidden test case."}
                  </p>
                ) : (
                  <label className="mt-2 flex items-center gap-2">
                    <input type="checkbox" checked={addHiddenCase} onChange={(event) => setAddHiddenCase(event.target.checked)} className="size-4 accent-action" />
                    Add one now (you can also add test cases after saving)
                  </label>
                )}
                {addHiddenCase && (
                  <div className="mt-4 grid gap-5 sm:grid-cols-2">
                    <TestDataField
                      label="Input"
                      fileLabel="Load input from file"
                      rows={6}
                      value={values.hiddenInput}
                      onChange={(hiddenInput) => setValues((current) => ({ ...current, hiddenInput }))}
                      errors={sizeErrors.input ?? fieldErrors["testCases[0].Input"]}
                    />
                    <TestDataField
                      label="Expected output"
                      fileLabel="Load output from file"
                      rows={6}
                      value={values.hiddenOutput}
                      onChange={(hiddenOutput) => setValues((current) => ({ ...current, hiddenOutput }))}
                      errors={sizeErrors.output ?? fieldErrors["testCases[0].ExpectedOutput"]}
                    />
                  </div>
                )}
              </fieldset>
            )}
          </div>
          <StatementPreview sections={sections} />
        </div>
        <FormActions
          contest={contest}
          existing={existing}
          submitting={submitting}
          warnings={warnings}
          onSaveAnyway={() => save(true)}
          onKeepEditing={() => setWarnings([])}
        />
      </form>
    </ProblemFormLayout>
  );
}

interface CheckingValues {
  caseSensitive: boolean;
  spaceChangeSensitive: boolean;
  floatAbsoluteTolerance: string;
  floatRelativeTolerance: string;
}

const toleranceError = "Use zero or a positive number, for example 1e-6.";

function checkingValues(checking: OutputChecking | null | undefined): CheckingValues {
  return {
    caseSensitive: checking?.caseSensitive ?? false,
    spaceChangeSensitive: checking?.spaceChangeSensitive ?? false,
    floatAbsoluteTolerance: checking?.floatAbsoluteTolerance?.toString() ?? "",
    floatRelativeTolerance: checking?.floatRelativeTolerance?.toString() ?? "",
  };
}

function parseTolerance(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") {
    return null;
  }

  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function TophProblemForm({ contest, existing }: FormProps) {
  const [values, setValues] = useState({
    label: existing?.label ?? "",
    title: existing?.title ?? "",
    externalProblemId: existing?.externalProblemId ?? "",
    externalProblemUrl: existing?.externalProblemUrl ?? "",
  });
  const { submit, submitting, error, fieldErrors } = useProblemSubmit(contest);

  const update = (field: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(
      () => (existing ? problemsApi.updateToph(contest.id, existing.id, values) : problemsApi.createToph(contest.id, values)),
      existing ? "Problem saved." : "Problem added.",
    );
  }

  return (
    <ProblemFormLayout contest={contest} existing={existing} title={existing ? "Edit Toph problem" : "Add Toph problem"} error={error}>
      <p className="mt-2 max-w-prose text-muted">
        Only organizers see this reference. Participants won't see a statement for this problem until an authorized Toph
        integration is available.
      </p>
      <form noValidate onSubmit={handleSubmit} className="mt-6">
        <div className="max-w-3xl space-y-6">
          <LabelAndTitle values={values} update={update} fieldErrors={fieldErrors} />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="Toph problem ID"
              required
              maxLength={fieldLimits.tophProblemId}
              value={values.externalProblemId}
              onChange={update("externalProblemId")}
              errors={fieldErrors.externalProblemId}
            />
            <TextField
              label="Toph problem URL"
              type="url"
              required
              maxLength={fieldLimits.tophProblemUrl}
              value={values.externalProblemUrl}
              onChange={update("externalProblemUrl")}
              errors={fieldErrors.externalProblemUrl}
            />
          </div>
        </div>
        <FormActions contest={contest} existing={existing} submitting={submitting} />
      </form>
    </ProblemFormLayout>
  );
}

function ProblemFormLayout({ contest, existing, title, error, children }: FormProps & { title: string; error: string | null; children: ReactNode }) {
  return (
    <section>
      <Breadcrumb contest={contest} existing={existing} />
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
      {error && (
        <div className="mt-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {children}
    </section>
  );
}

function LabelAndTitle<T extends { label: string; title: string }>({
  values,
  update,
  fieldErrors,
  showLabel = true,
}: {
  values: T;
  update: (field: keyof T) => (event: { target: { value: string } }) => void;
  fieldErrors: FieldErrors;
  showLabel?: boolean;
}) {
  return (
    <div className={`max-w-3xl ${showLabel ? "grid gap-5 sm:grid-cols-[10rem_1fr]" : "grid gap-5"}`}>
      {showLabel && (
        <TextField
          label="Label"
          hint="For example A"
          required
          maxLength={fieldLimits.problemLabel}
          value={values.label}
          onChange={update("label")}
          errors={fieldErrors.label}
        />
      )}
      <TextField label="Title" required maxLength={fieldLimits.problemTitle} value={values.title} onChange={update("title")} errors={fieldErrors.title} />
    </div>
  );
}

function Breadcrumb({ contest, existing }: FormProps) {
  const crumbs = [
    ...(contest.isPracticeLibrary
      ? [{ to: "/practice", label: "Practice problems" }]
      : [
          { to: "/organizer/contests", label: "Contests" },
          { to: `/organizer/contests/${contest.id}`, label: contest.title },
        ]),
    ...(existing ? [{ to: `${organizerProblemsPath(contest.id)}/${existing.id}`, label: existing.title }] : []),
  ];

  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        {crumbs.map((crumb, index) => (
          <li key={crumb.to} className="flex items-center gap-x-2">
            {index > 0 && <span aria-hidden="true">›</span>}
            <Link to={crumb.to} className="hover:text-action">
              {crumb.label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

interface StatementCheck {
  hasSample: boolean;
  hasHidden: boolean;
  adding: boolean;
  constraints: string;
  timeLimit: string;
  memoryLimit: string;
}

export function statementWarnings(check: StatementCheck): string[] {
  return [
    ...(check.hasSample ? [] : [check.adding ? "No sample test yet. Add samples on the problem page after saving." : "No sample test."]),
    ...(check.hasHidden ? [] : ["No hidden test. Submissions are judged on hidden tests."]),
    ...(check.constraints.trim() === "" ? ["Constraints are empty."] : []),
    ...(check.timeLimit.trim() === "" ? ["Time limit is missing."] : []),
    ...(check.memoryLimit.trim() === "" ? ["Memory limit is missing."] : []),
  ];
}

interface WarningProps {
  warnings?: string[];
  onSaveAnyway?: () => void;
  onKeepEditing?: () => void;
}

function FormActions({ contest, existing, submitting, warnings = [], onSaveAnyway, onKeepEditing }: FormProps & WarningProps & { submitting: boolean }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-8 border-t border-rule bg-surface/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 2xl:-mx-12 2xl:px-12">
      {warnings.length > 0 ? (
        <div role="alertdialog" aria-labelledby="save-warnings-heading" className="flex flex-wrap items-end justify-between gap-3 pr-14 sm:pr-16">
          <div className="min-w-0 text-sm">
            <p id="save-warnings-heading" className="font-semibold">
              Check before saving
            </p>
            <ul className="mt-1 list-disc pl-5 text-muted">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={onKeepEditing}>
              Keep editing
            </Button>
            <Button onClick={onSaveAnyway} busy={submitting}>
              {submitting ? "Saving…" : "Save anyway"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-3 pr-14 sm:pr-16">
          <ButtonLink variant="secondary" to={existing ? `${organizerProblemsPath(contest.id)}/${existing.id}` : problemsHome(contest).to}>
            Cancel
          </ButtonLink>
          <Button type="submit" busy={submitting}>
            {submitting ? "Saving…" : existing ? "Save changes" : "Add problem"}
          </Button>
        </div>
      )}
    </div>
  );
}
