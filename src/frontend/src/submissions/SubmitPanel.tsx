import { lazy, Suspense, useId, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { controlClasses, Field, FieldErrors } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { fieldLimits, utf8Length } from "../fieldLimits";
import { editorLanguages } from "./submissionFormat";
import { submissionsApi, type Submission, type SubmissionLanguage } from "./submissionsApi";

const CodeEditor = lazy(() => import("./CodeEditor"));

const defaultLanguage = "cpp17";

interface SubmitPanelProps {
  contestId: string;
  problemId: string;
  onSubmitted: (submission: Submission) => void;
}

export function SubmitPanel({ contestId, problemId, onSubmitted }: SubmitPanelProps) {
  const { state, reload } = useApiData(() => submissionsApi.languages(), []);

  return (
    <section aria-labelledby="submit-heading" className="mt-10 border-t border-rule pt-6">
      <h2 id="submit-heading" className="text-xl font-bold">
        Submit a solution
      </h2>
      {state.status === "loading" && <LoadingState label="Loading languages" />}
      {state.status === "error" && (
        <div className="mt-3">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && (
        <SubmitForm contestId={contestId} problemId={problemId} languages={state.data} onSubmitted={onSubmitted} />
      )}
    </section>
  );
}

function SubmitForm({ contestId, problemId, languages, onSubmitted }: SubmitPanelProps & { languages: SubmissionLanguage[] }) {
  const [language, setLanguage] = useState(languages.some((l) => l.id === defaultLanguage) ? defaultLanguage : (languages[0]?.id ?? ""));
  const [sourceCode, setSourceCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [languageErrors, setLanguageErrors] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const editorId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitted(false);
    setLanguageErrors([]);
    const localErrors = sourceCode.trim() === ""
      ? ["Write your solution before submitting."]
      : utf8Length(sourceCode) > fieldLimits.sourceCodeBytes
        ? ["Source code must be at most 64 KB."]
        : [];
    setSourceErrors(localErrors);
    if (localErrors.length > 0) {
      return;
    }

    setBusy(true);
    try {
      onSubmitted(await submissionsApi.submit(contestId, problemId, language, sourceCode));
      setSubmitted(true);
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
    <form noValidate onSubmit={submit} aria-labelledby="submit-heading" className="mt-4 space-y-4">
      <Field label="Language" errors={languageErrors} className="max-w-xs">
        {(control) => (
          <select {...control} className={controlClasses(languageErrors.length > 0)} value={language} onChange={(event) => setLanguage(event.target.value)}>
            {languages.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <div>
        <p id={`${editorId}-label`} className="font-semibold">
          Source code
        </p>
        <p id={`${editorId}-hint`} className="mt-0.5 text-sm text-muted">
          Up to 64 KB. In the editor, press Ctrl+M to let Tab move focus instead of inserting a tab.
        </p>
        <div className="mt-1.5">
          <Suspense fallback={<LoadingState label="Loading the code editor" />}>
            <CodeEditor
              value={sourceCode}
              language={editorLanguages[language] ?? "plaintext"}
              label="Source code"
              describedBy={`${editorId}-hint${sourceErrors.length > 0 ? ` ${editorId}-error` : ""}`}
              onChange={setSourceCode}
            />
          </Suspense>
        </div>
        <FieldErrors id={`${editorId}-error`} errors={sourceErrors} />
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {submitted && <Alert tone="success">Submitted. It's waiting to be judged; its result appears below.</Alert>}

      <Button type="submit" busy={busy}>
        {busy ? "Submitting…" : "Submit"}
      </Button>
    </form>
  );
}
