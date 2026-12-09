import { lazy, Suspense, useId, useState } from "react";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { Alert } from "../components/Alert";
import { useRevealWhen } from "../components/reveal";
import { Button } from "../components/Button";
import { FieldErrors } from "../components/Field";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { fieldLimits, utf8Length } from "../fieldLimits";
import { judgedTestNumber, problemsApi, type ProblemDetail } from "../problems/problemsApi";
import { RunResult } from "../submissions/RunResult";
import { editorLanguages } from "../submissions/submissionFormat";
import { submissionsApi, type CodeRunResult, type SubmissionLanguage } from "../submissions/submissionsApi";

import { starterCode, sourceFileName, isStarterCode } from "../submissions/codeTemplates";

const CodeEditor = lazy(() => import("../submissions/CodeEditor"));

const defaultLanguage = "cpp17";

interface SectionProps {
  contestId: string;
  problem: ProblemDetail;
}

export function SolutionTestSection(props: SectionProps) {
  const { state, reload } = useApiData(() => submissionsApi.languages(), []);

  return (
    <section aria-labelledby="solution-test-heading" className="mt-10">
      <h2 id="solution-test-heading" className="text-xl font-bold">
        Test a solution
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        Run a correct solution on every test case, samples and hidden, with this problem's limits. Use it to check expected
        outputs and limits before participants see the problem. The code and results aren't saved.
      </p>
      {state.status === "loading" && <LoadingState label="Loading languages" />}
      {state.status === "error" && (
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && <SolutionTestForm {...props} languages={state.data} />}
    </section>
  );
}

function SolutionTestForm({ contestId, problem, languages }: SectionProps & { languages: SubmissionLanguage[] }) {
  const [language, setLanguage] = useState(languages.some((l) => l.id === defaultLanguage) ? defaultLanguage : (languages[0]?.id ?? ""));
  const [sourceCode, setSourceCode] = useState(() => starterCode(language));
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CodeRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [languageErrors, setLanguageErrors] = useState<string[]>([]);
  const id = useId();

  function changeLanguage(next: string) {
    if (sourceCode.trim() === "" || isStarterCode(sourceCode)) {
      setSourceCode(starterCode(next));
    }
    setLanguage(next);
  }

  function resetCode() {
    if (isStarterCode(sourceCode) || window.confirm("Replace your code with the starter code? Use Ctrl+Z in the editor to undo.")) {
      setSourceCode(starterCode(language));
    }
  }
  const hasTests = problem.testCases.length > 0;
  const resultRef = useRevealWhen<HTMLDivElement>(result);

  function testLabel(position: number): string {
    const testCase = problem.testCases.find((t) => t.position === position);
    if (!testCase) {
      return `Test ${position}`;
    }

    const group = problem.testCases.filter((t) => t.isSample === testCase.isSample);
    const number = group.indexOf(testCase) + 1;
    return `${testCase.isSample ? `Sample ${number}` : `Hidden test ${number}`} · test ${judgedTestNumber(problem.testCases, position)}`;
  }

  async function run() {
    setError(null);
    setLanguageErrors([]);
    const localErrors =
      sourceCode.trim() === "" || isStarterCode(sourceCode)
        ? ["Write some code before running it."]
        : utf8Length(sourceCode) > fieldLimits.sourceCodeBytes
          ? ["Source code must be at most 64 KB."]
          : [];
    setSourceErrors(localErrors);
    if (localErrors.length > 0) {
      return;
    }

    setRunning(true);
    setResult(null);
    try {
      setResult(await problemsApi.run(contestId, problem.id, language, sourceCode));
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : new ApiError(0, "Running failed. Try again.");
      setLanguageErrors(apiError.fieldErrors.language ?? []);
      setSourceErrors(apiError.fieldErrors.sourceCode ?? []);
      setError(Object.keys(apiError.fieldErrors).length > 0 ? null : apiError.message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mt-4 overflow-hidden card">
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-b border-rule px-4 py-2.5">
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

      <Suspense fallback={<LoadingState label="Loading the code editor" />}>
        <CodeEditor
          value={sourceCode}
          language={editorLanguages[language] ?? "plaintext"}
          label="Solution source code"
          describedBy={`${id}-hint${sourceErrors.length > 0 ? ` ${id}-error` : ""}`}
          className="h-80"
          fileName={sourceFileName(language)}
          onChange={setSourceCode}
          onReset={resetCode}
        />
      </Suspense>
      <div className="border-t border-rule px-4 py-1.5">
        <p id={`${id}-hint`} className="text-xs text-muted">
          Source code, up to 64 KB. Press Ctrl+M to let Tab move focus instead of inserting a tab.
        </p>
        <FieldErrors id={`${id}-error`} errors={sourceErrors} />
      </div>

      <div className="space-y-3 border-t border-rule px-4 py-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <p id={`${id}-run-hint`} className="mr-auto text-xs text-muted">
            {hasTests
              ? `Runs on all ${problem.testCases.length === 1 ? "1 test case" : `${problem.testCases.length} test cases`}. Large tests can take a while.`
              : "Add test cases before testing a solution."}
          </p>
          <Button busy={running} disabled={!hasTests} aria-describedby={`${id}-run-hint`} onClick={run}>
            {running ? "Running all tests…" : "Run all test cases"}
          </Button>
        </div>
        <div aria-live="polite" ref={resultRef} className="scroll-mb-4">
          {result && <RunResult result={result} allTests testLabel={testLabel} />}
        </div>
      </div>
    </div>
  );
}
