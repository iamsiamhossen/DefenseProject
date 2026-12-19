import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { useRevealWhen } from "../components/reveal";
import { Button } from "../components/Button";
import { FieldErrors } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { fieldLimits, utf8Length } from "../fieldLimits";
import { useArrivalReport, useExternalPasteReporter, useWindowLeaveSignals } from "../signals/useActivitySignals";
import { TextArea } from "../components/TextField";
import { CustomRunResultView, RunResult } from "./RunResult";
import { editorLanguages, formatUsage } from "./submissionFormat";
import { SubmissionResult } from "./SubmissionResult";
import { isAwaitingResult, submissionsApi, type CodeRunResult, type CustomRunResult, type Submission, type SubmissionLanguage } from "./submissionsApi";

import { lastDraftLanguage, loadDraft, saveDraft } from "./codeDrafts";
import { starterCode, sourceFileName, isStarterCode } from "./codeTemplates";
import { practiceLibraryId } from "../practice/practiceApi";

const CodeEditor = lazy(() => import("./CodeEditor"));

const defaultLanguage = "cpp17";

export const latestSubmissionRefreshMs = 3_000;

interface SubmitPanelProps {
  contestId: string;
  problemId: string;
  practice?: boolean;
  monitored?: boolean;
  openTestCount: number;
  onSubmitted: (submission: Submission) => void;
  onJudged?: () => void;
}

export function SubmitPanel(props: SubmitPanelProps) {
  const { state, reload } = useApiData(() => submissionsApi.languages(), []);
  useWindowLeaveSignals(props.contestId, props.monitored === true);
  useArrivalReport(props.contestId, props.monitored === true);

  return (
    <section aria-labelledby="submit-heading" className="overflow-hidden card">
      {state.status === "ready" ? (
        <SubmitForm {...props} languages={state.data} />
      ) : (
        <>
          <PanelHeading gym={props.contestId === practiceLibraryId} />
          <div className="px-4 pb-4">
            {state.status === "loading" && <LoadingState label="Loading languages" />}
            {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
          </div>
        </>
      )}
    </section>
  );
}

function PanelHeading({ gym }: { gym: boolean }) {
  return (
    <h2 id="submit-heading" className="px-4 pt-3 text-sm font-bold">
      {gym ? "Gym submission" : "Submit a solution"}
    </h2>
  );
}

function SubmitForm({ contestId, problemId, practice = false, monitored = false, openTestCount, onSubmitted, onJudged, languages }: SubmitPanelProps & { languages: SubmissionLanguage[] }) {
  const reportExternalPaste = useExternalPasteReporter(contestId, monitored);
  const [language, setLanguage] = useState(() => initialLanguage(contestId, problemId, languages));
  const [sourceCode, setSourceCode] = useState(() => loadDraft(contestId, problemId, language) ?? starterCode(language));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [languageErrors, setLanguageErrors] = useState<string[]>([]);
  const [latest, setLatest] = useState<Submission | null>(null);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<CodeRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [inputErrors, setInputErrors] = useState<string[]>([]);
  const [customRunning, setCustomRunning] = useState(false);
  const [customResult, setCustomResult] = useState<CustomRunResult | null>(null);
  const id = useId();
  const runResultRef = useRevealWhen<HTMLDivElement>(runResult ?? customResult);
  const executing = running || customRunning;

  useEffect(() => {
    saveDraft(contestId, problemId, language, sourceCode);
  }, [contestId, problemId, language, sourceCode]);

  function changeLanguage(next: string) {
    const draft = loadDraft(contestId, problemId, next);
    if (draft !== null) {
      setSourceCode(draft);
    } else if (sourceCode.trim() === "" || isStarterCode(sourceCode)) {
      setSourceCode(starterCode(next));
    }
    setLanguage(next);
  }

  function resetCode() {
    if (isStarterCode(sourceCode) || window.confirm("Replace your code with the starter code? Use Ctrl+Z in the editor to undo.")) {
      setSourceCode(starterCode(language));
    }
  }

  function sourceProblems(emptyMessage: string): string[] {
    if (sourceCode.trim() === "" || isStarterCode(sourceCode)) {
      return [emptyMessage];
    }

    return utf8Length(sourceCode) > fieldLimits.sourceCodeBytes ? ["Source code must be at most 64 KB."] : [];
  }

  async function run() {
    setRunError(null);
    setLanguageErrors([]);
    const localSourceErrors = sourceProblems("Write some code before running it.");
    setSourceErrors(localSourceErrors);
    if (localSourceErrors.length > 0) {
      return;
    }

    setRunning(true);
    setRunResult(null);
    setCustomResult(null);
    try {
      setRunResult(await submissionsApi.run(contestId, problemId, language, sourceCode));
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Running failed. Try again.");
      setLanguageErrors(apiError.fieldErrors.language ?? []);
      setSourceErrors(apiError.fieldErrors.sourceCode ?? []);
      setRunError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setRunning(false);
    }
  }

  async function runCustom() {
    setRunError(null);
    setLanguageErrors([]);
    const localSourceErrors = sourceProblems("Write some code before running it.");
    const localInputErrors = utf8Length(customInput) > fieldLimits.customInputBytes ? ["Input must be at most 64 KB."] : [];
    setSourceErrors(localSourceErrors);
    setInputErrors(localInputErrors);
    if (localSourceErrors.length > 0 || localInputErrors.length > 0) {
      return;
    }

    setCustomRunning(true);
    setCustomResult(null);
    setRunResult(null);
    try {
      setCustomResult(await submissionsApi.runCustom(contestId, problemId, language, sourceCode, customInput));
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Running failed. Try again.");
      setLanguageErrors(apiError.fieldErrors.language ?? []);
      setSourceErrors(apiError.fieldErrors.sourceCode ?? []);
      setInputErrors(apiError.fieldErrors.input ?? []);
      setRunError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setCustomRunning(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLanguageErrors([]);
    const localErrors = sourceProblems("Write your solution before submitting.");
    setSourceErrors(localErrors);
    if (localErrors.length > 0) {
      return;
    }

    setBusy(true);
    try {
      const submission = await submissionsApi.submit(contestId, problemId, language, sourceCode);
      setLatest(submission);
      onSubmitted(submission);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Submitting failed. Try again.");
      setLanguageErrors(apiError.fieldErrors.language ?? []);
      setSourceErrors(apiError.fieldErrors.sourceCode ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-labelledby="submit-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule px-4 py-2.5">
        <h2 id="submit-heading" className="text-sm font-bold">
          {contestId === practiceLibraryId ? "Gym submission" : "Submit a solution"}
        </h2>
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-language`} className="text-xs text-muted">
            Language
          </label>
          <select
            id={`${id}-language`}
            aria-invalid={languageErrors.length > 0 || undefined}
            aria-describedby={languageErrors.length > 0 ? `${id}-language-error` : undefined}
            className={`rounded-md border bg-surface py-1.5 pr-8 pl-2.5 text-sm text-ink ${languageErrors.length > 0 ? "border-danger" : "border-rule"}`}
            value={language}
            onChange={(event) => changeLanguage(event.target.value)}
          >
            {languages.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
        {languageErrors.length > 0 && (
          <div className="w-full">
            <FieldErrors id={`${id}-language-error`} errors={languageErrors} />
          </div>
        )}
      </div>
      {monitored && (
        <p role="note" className="flex items-center gap-2 border-b border-rule bg-surface-2 px-4 py-2 text-xs text-muted">
          <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-action" />
          Fair play: leaving full screen, switching away from this window, and pasting code copied from outside the site are logged for the organizers.
        </p>
      )}
      {practice && (
        <p className="border-b border-rule px-4 py-2 text-xs text-muted">
          {contestId === practiceLibraryId
            ? "Gym submissions are judged like contest submissions but never change any standings."
            : "The contest is over, so new submissions are judged but never change the final standings."}
        </p>
      )}

      <div>
        <Suspense fallback={<LoadingState label="Loading the code editor" />}>
          <CodeEditor
            value={sourceCode}
            language={editorLanguages[language] ?? "plaintext"}
            label="Source code"
            describedBy={`${id}-hint${sourceErrors.length > 0 ? ` ${id}-error` : ""}`}
            className="h-80 sm:h-[26rem]"
            fileName={sourceFileName(language)}
            onChange={setSourceCode}
            onReset={resetCode}
            onExternalPaste={reportExternalPaste}
          />
        </Suspense>
        <div className="border-t border-rule px-4 py-1.5">
          <p id={`${id}-hint`} className="text-xs text-muted">
            Source code, up to 64 KB. Press Ctrl+M to let Tab move focus instead of inserting a tab.
          </p>
          <FieldErrors id={`${id}-error`} errors={sourceErrors} />
        </div>
      </div>

      <div className="space-y-3 border-t border-rule px-4 py-3">
        {error && <Alert tone="error">{error}</Alert>}
        {runError && <Alert tone="error">{runError}</Alert>}
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p id={`${id}-run-hint`} className="mr-auto text-xs text-muted">
            {openTestCount === 0
              ? "This problem has no samples to run. Try your code on custom input, or submit to be judged."
              : `Run test cases checks your code on the ${openTestCount === 1 ? "sample" : `${openTestCount} samples`} above. Submit judges it on every test, including hidden ones.`}
          </p>
          <Button variant="secondary" aria-expanded={customOpen} aria-controls={`${id}-custom`} onClick={() => setCustomOpen((open) => !open)}>
            Custom input
          </Button>
          <Button variant="secondary" busy={running} disabled={busy || customRunning || openTestCount === 0} aria-describedby={`${id}-run-hint`} onClick={run}>
            {running ? "Running tests…" : "Run test cases"}
          </Button>
          <Button type="submit" busy={busy} disabled={executing}>
            {busy ? "Submitting…" : "Submit"}
          </Button>
        </div>
        {customOpen && (
          <div id={`${id}-custom`} className="space-y-2 rounded-md border border-rule bg-ground px-3 py-3">
            <TextArea
              label="Custom input"
              hint="Up to 64 KB. Runs once with the problem's limits. Nothing is saved or judged."
              errors={inputErrors}
              monospace
              spellCheck={false}
              rows={5}
              value={customInput}
              onChange={(event) => setCustomInput(event.target.value)}
            />
            <div className="flex justify-end">
              <Button variant="secondary" busy={customRunning} disabled={busy || running} onClick={runCustom}>
                {customRunning ? "Running…" : "Run with this input"}
              </Button>
            </div>
          </div>
        )}
        {latest && (
          <LatestSubmission
            key={latest.id}
            contestId={contestId}
            submission={latest}
            practice={practice}
            onResolved={() => onJudged?.()}
          />
        )}
        <div aria-live="polite" ref={runResultRef} className="scroll-mb-4">
          {runResult && <RunResult result={runResult} />}
          {customResult && <CustomRunResultView result={customResult} />}
        </div>
      </div>
    </form>
  );
}

function initialLanguage(contestId: string, problemId: string, languages: SubmissionLanguage[]): string {
  const available = (id: string | null) => id !== null && languages.some((l) => l.id === id);
  const last = lastDraftLanguage(contestId, problemId);
  if (available(last)) {
    return last!;
  }

  return available(defaultLanguage) ? defaultLanguage : (languages[0]?.id ?? "");
}

function LatestSubmission({
  contestId,
  submission,
  practice,
  onResolved,
}: {
  contestId: string;
  submission: Submission;
  practice: boolean;
  onResolved: () => void;
}) {
  const [current, setCurrent] = useState(submission);
  const awaiting = isAwaitingResult(current);
  const resolved = useRef(onResolved);

  useEffect(() => {
    resolved.current = onResolved;
  }, [onResolved]);

  useEffect(() => {
    if (!awaiting) {
      return;
    }

    const timer = window.setTimeout(() => {
      submissionsApi.get(contestId, current.id).then(
        ({ submission: next }) => {
          setCurrent(next);
          if (!isAwaitingResult(next)) {
            resolved.current();
          }
        },
        () => setCurrent((value) => ({ ...value })),
      );
    }, latestSubmissionRefreshMs);
    return () => window.clearTimeout(timer);
  }, [awaiting, contestId, current]);

  const usage = formatUsage(current.executionTimeMs, current.memoryKb);
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-ground px-3 py-2 text-sm">
      <span className="font-medium">{practice && contestId === practiceLibraryId ? "Gym submission" : "Your submission"}</span>
      <SubmissionResult submission={current} />
      {usage && <span className="text-muted tabular-nums">{usage}</span>}
      {awaiting && <span className="text-xs text-muted">Updates automatically</span>}
      <Link to={`/contests/${contestId}/submissions/${current.id}`} className="ml-auto text-sm font-medium text-action hover:text-action-strong">
        Details
      </Link>
    </div>
  );
}
