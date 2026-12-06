import { Pill, type PillTone } from "../components/Pill";
import { formatUsage } from "./submissionFormat";
import type { CodeRunResult, CustomRunOutcome, CustomRunResult, TestRunOutcome, TestRunResult } from "./submissionsApi";

const outcomes: Record<TestRunOutcome, { label: string; tone: PillTone }> = {
  Passed: { label: "Passed", tone: "success" },
  WrongAnswer: { label: "Wrong answer", tone: "danger" },
  TimeLimitExceeded: { label: "Time limit exceeded", tone: "limit" },
  MemoryLimitExceeded: { label: "Memory limit exceeded", tone: "limit" },
  RuntimeError: { label: "Runtime error", tone: "danger" },
};

const customOutcomes: Record<CustomRunOutcome, { label: string; tone: PillTone }> = {
  Finished: { label: "Finished", tone: "success" },
  TimeLimitExceeded: { label: "Time limit exceeded", tone: "limit" },
  MemoryLimitExceeded: { label: "Memory limit exceeded", tone: "limit" },
  RuntimeError: { label: "Runtime error", tone: "danger" },
};

function OutputBlock({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0">
      <h5 className="text-xs font-medium text-muted">{title}</h5>
      <pre className="mt-1 max-h-48 overflow-auto rounded-lg border border-code-rule bg-code px-3 py-2 font-mono text-sm text-code-ink whitespace-pre-wrap">{text}</pre>
    </div>
  );
}

interface RunResultProps {
  result: CodeRunResult;
  allTests?: boolean;
  testLabel?: (number: number) => string;
}

export function RunResult({ result, allTests = false, testLabel = (number) => `Test ${number}` }: RunResultProps) {
  if (result.compilationError) {
    return (
      <div className="space-y-3 rounded-md border border-rule px-3 py-3">
        <h3 className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          Test run
          <Pill tone="accent">Compilation error</Pill>
        </h3>
        <OutputBlock title="Compiler messages" text={result.compilerOutput || "(no compiler output)"} />
      </div>
    );
  }

  const passed = result.tests.filter((test) => test.outcome === "Passed").length;
  const all = passed === result.tests.length;
  return (
    <div className="rounded-md border border-rule">
      <h3 className="flex flex-wrap items-center gap-3 border-b border-rule px-3 py-2.5 text-sm font-semibold">
        Test run
        <Pill tone={all ? "success" : "danger"}>
          {passed} of {result.tests.length} {allTests ? (result.tests.length === 1 ? "test" : "tests") : result.tests.length === 1 ? "sample" : "samples"} passed
        </Pill>
      </h3>
      <ul className="divide-y divide-rule">
        {result.tests.map((test) => (
          <TestRow key={test.number} test={test} label={testLabel(test.number)} outputTitle={allTests ? "Output" : "Your output"} />
        ))}
      </ul>
      <p className="border-t border-rule px-3 py-2 text-xs text-muted">
        {allTests
          ? "Ran every test case, samples and hidden, with the problem's limits. Nothing is saved."
          : "Running checks only the samples. Submit to be judged on every test, including hidden ones."}
      </p>
    </div>
  );
}

function TestRow({ test, label: testLabel, outputTitle }: { test: TestRunResult; label: string; outputTitle: string }) {
  const { label, tone } = outcomes[test.outcome];
  const usage = formatUsage(test.timeMs, test.memoryKb);
  return (
    <li>
      <details open={test.outcome !== "Passed"} className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm hover:bg-ground/50">
          <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-90">
            ›
          </span>
          <span className="font-medium">{testLabel}</span>
          <Pill tone={tone}>{label}</Pill>
          {usage && <span className="text-muted tabular-nums">{usage}</span>}
        </summary>
        <div className="space-y-3 px-3 pt-1 pb-3">
          <OutputBlock title="Input" text={test.input} />
          <div className="grid gap-3 sm:grid-cols-2">
            <OutputBlock title="Expected output" text={test.expectedOutput || "(no output)"} />
            <OutputBlock title={outputTitle} text={test.output || "(no output)"} />
          </div>
          {test.errorOutput && <OutputBlock title="Error output" text={test.errorOutput} />}
          {test.truncated && <p className="text-xs text-muted">Long text was cut to the first 64 KB.</p>}
        </div>
      </details>
    </li>
  );
}

export function CustomRunResultView({ result }: { result: CustomRunResult }) {
  if (result.compilationError || result.outcome === null) {
    return (
      <div className="space-y-3 rounded-md border border-rule px-3 py-3">
        <h3 className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          Custom input run
          <Pill tone="accent">Compilation error</Pill>
        </h3>
        <OutputBlock title="Compiler messages" text={result.compilerOutput || "(no compiler output)"} />
      </div>
    );
  }

  const { label, tone } = customOutcomes[result.outcome];
  const usage = formatUsage(result.timeMs, result.memoryKb);
  return (
    <div className="rounded-md border border-rule">
      <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule px-3 py-2.5 text-sm font-semibold">
        Custom input run
        <Pill tone={tone}>{label}</Pill>
        {usage && <span className="font-normal text-muted tabular-nums">{usage}</span>}
      </h3>
      <div className="space-y-3 px-3 py-3">
        <OutputBlock title="Output" text={result.output || "(no output)"} />
        {result.errorOutput && <OutputBlock title="Error output" text={result.errorOutput} />}
        {result.truncated && <p className="text-xs text-muted">Long text was cut to the first 64 KB.</p>}
      </div>
      <p className="border-t border-rule px-3 py-2 text-xs text-muted">Ran once on your input with the problem's limits. Nothing is saved or judged.</p>
    </div>
  );
}
