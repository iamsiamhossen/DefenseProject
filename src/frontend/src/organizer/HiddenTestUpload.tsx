import { FolderUp } from "lucide-react";
import { useRef, useState } from "react";
import { ApiError } from "../api/client";
import { Alert } from "../components/Alert";
import { Button } from "../components/Button";
import { fieldLimits } from "../fieldLimits";
import { problemsApi } from "../problems/problemsApi";
import { expandFiles, pairInOrder, pairTestFiles, readTextFile, type NamedBlob, type PairedTestFiles } from "./testFiles";
import { ZipError } from "./zipReader";

type Mode = "byName" | "inOrder";
type Progress = { done: number; total: number; error: string | null; finished: boolean };

const fileTypes = ".zip,.in,.inp,.input,.out,.ans,.a,.output,.sol,.ok,.txt,application/zip,text/plain";

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function baseName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

export function HiddenTestUpload({ contestId, problemId, onUploaded }: { contestId: string; problemId: string; onUploaded: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("byName");
  const [selection, setSelection] = useState<PairedTestFiles | null>(null);
  const [inputs, setInputs] = useState<NamedBlob[]>([]);
  const [outputs, setOutputs] = useState<NamedBlob[]>([]);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);

  const tooLarge = selection?.pairs.filter((pair) => pair.input.blob.size > fieldLimits.hiddenTestTextBytes || pair.output.blob.size > fieldLimits.hiddenTestTextBytes) ?? [];
  const uploading = progress !== null && !progress.finished;
  const unbalanced = mode === "inOrder" && inputs.length !== outputs.length;

  async function expand(files: FileList | null): Promise<NamedBlob[] | null> {
    setReadError(null);
    setProgress(null);
    setReading(true);
    try {
      return await expandFiles([...(files ?? [])]);
    } catch (caught) {
      setReadError(caught instanceof ZipError ? caught.message : "The files couldn't be read.");
      return null;
    } finally {
      setReading(false);
    }
  }

  async function chooseByName(files: FileList | null) {
    const expanded = await expand(files);
    if (expanded) {
      setSelection(pairTestFiles(expanded));
    }
  }

  async function chooseSide(side: "input" | "output", files: FileList | null) {
    const expanded = await expand(files);
    if (!expanded) {
      return;
    }

    const nextInputs = side === "input" ? expanded : inputs;
    const nextOutputs = side === "output" ? expanded : outputs;
    setInputs(nextInputs);
    setOutputs(nextOutputs);
    setSelection(nextInputs.length > 0 && nextOutputs.length > 0 ? pairInOrder(nextInputs, nextOutputs) : null);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setSelection(null);
    setInputs([]);
    setOutputs([]);
    setReadError(null);
    setProgress(null);
  }

  async function upload() {
    if (!selection) {
      return;
    }

    const total = selection.pairs.length;
    setProgress({ done: 0, total, error: null, finished: false });
    for (const [index, pair] of selection.pairs.entries()) {
      try {
        const [input, expectedOutput] = await Promise.all([readTextFile(pair.input.blob), readTextFile(pair.output.blob)]);
        await problemsApi.addTestCase(contestId, problemId, { input, expectedOutput, isSample: false });
        setProgress({ done: index + 1, total, error: null, finished: index + 1 === total });
      } catch (caught) {
        const message = caught instanceof ApiError ? caught.message : "The upload failed.";
        setProgress({ done: index, total, error: `test ${pair.name} (${baseName(pair.input.name)}): ${message}`, finished: true });
        return;
      }
    }

    onUploaded();
  }

  function close() {
    const saved = progress?.done ?? 0;
    setOpen(false);
    switchMode(mode);
    if (saved > 0) {
      onUploaded();
    }
  }

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <FolderUp aria-hidden="true" />
        Upload test files
      </Button>
    );
  }

  return (
    <section aria-label="Upload hidden test files" className="w-full card px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Upload hidden test files</h3>
        <div role="group" aria-label="How to pair files" className="inline-flex gap-1 rounded-lg border border-rule bg-surface-2 p-1 text-sm">
          {(
            [
              ["byName", "Match by name"],
              ["inOrder", "Inputs and outputs separately"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={uploading}
              onClick={() => switchMode(value)}
              className={`rounded-md px-3 py-1 font-medium ${mode === value ? "bg-action text-on-action" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "byName" ? (
        <div className="mt-3">
          <p className="text-sm text-muted">
            Choose a <strong className="font-medium text-ink">.zip</strong> or text files. Each input is matched with the answer that has the same test name, for example{" "}
            <Code>01.in</Code> + <Code>01.out</Code>, <Code>1.in</Code> + <Code>1.ans</Code>, <Code>input/input00.txt</Code> + <Code>output/output00.txt</Code>,{" "}
            <Code>1_in.txt</Code> + <Code>1_out.txt</Code> or <Code>01</Code> + <Code>01.a</Code>.
          </p>
          <FilePicker label="Choose files or a ZIP" disabled={uploading || reading} onPick={chooseByName} />
        </div>
      ) : (
        <div className="mt-3">
          <p className="text-sm text-muted">
            Choose all input files, then all output files (or a .zip for each). They are sorted by name and paired in order: the first input with the first output, and so on.
            Both sides must have the same number of files.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <SidePicker label="Input files" count={inputs.length} disabled={uploading || reading} onPick={(files) => chooseSide("input", files)} />
            <SidePicker label="Output files" count={outputs.length} disabled={uploading || reading} onPick={(files) => chooseSide("output", files)} />
          </div>
          {unbalanced && inputs.length > 0 && outputs.length > 0 && (
            <p className="mt-3 text-sm font-medium text-danger">
              {inputs.length} input {inputs.length === 1 ? "file" : "files"} but {outputs.length} output {outputs.length === 1 ? "file" : "files"}. Choose the same number on both sides.
            </p>
          )}
        </div>
      )}

      {reading && <p className="mt-3 text-sm text-muted">Reading files…</p>}
      {readError && (
        <div className="mt-3">
          <Alert tone="error">{readError}</Alert>
        </div>
      )}

      {selection && (
        <div className="mt-4 border-t border-rule pt-4">
          <p className="font-medium">{selection.pairs.length === 1 ? "1 test case ready" : `${selection.pairs.length} test cases ready`}</p>
          {selection.pairs.length > 0 && (
            <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-rule">
              <table className="w-full text-left text-sm tabular-nums">
                <caption className="sr-only">Test case files</caption>
                <thead className="table-head sticky top-0 border-b border-rule">
                  <tr>
                    <th scope="col" className="px-3 py-1.5 font-medium">#</th>
                    <th scope="col" className="px-3 py-1.5 font-medium">Input</th>
                    <th scope="col" className="px-3 py-1.5 font-medium">Answer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {selection.pairs.map((pair, index) => (
                    <tr key={`${pair.name}-${index}`} className={tooLarge.includes(pair) ? "bg-danger/8" : undefined}>
                      <th scope="row" className="px-3 py-1.5 font-mono font-medium">{index + 1}</th>
                      <td className="px-3 py-1.5">
                        <span className="font-mono">{pair.input.name}</span> <span className="text-xs text-muted">{formatSize(pair.input.blob.size)}</span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className="font-mono">{pair.output.name}</span> <span className="text-xs text-muted">{formatSize(pair.output.blob.size)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selection.unmatched.length > 0 && (
            <p className="mt-3 text-sm text-verdict-limit">
              Not used: <span className="font-mono">{selection.unmatched.map((file) => file.name).join(", ")}</span>
              {mode === "byName" && ". If your files don't share names, use “Inputs and outputs separately”."}
            </p>
          )}
          {tooLarge.length > 0 && (
            <p className="mt-3 text-sm font-medium text-danger">
              {tooLarge.length === 1 ? "1 test is" : `${tooLarge.length} tests are`} over 1 MB. Hidden test data can be at most 1 MB per file.
            </p>
          )}
          {progress && (
            <div className="mt-3">
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-action transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
              <p role="status" className="mt-1 text-sm text-muted tabular-nums">
                Uploaded {progress.done} of {progress.total}
              </p>
              {progress.error && (
                <div className="mt-2">
                  <Alert tone="error">{`Stopped at ${progress.error} The tests before it were saved.`}</Alert>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        {selection && (
          <Button
            busy={uploading}
            disabled={selection.pairs.length === 0 || tooLarge.length > 0 || unbalanced || Boolean(progress?.error)}
            onClick={upload}
          >
            {uploading ? "Uploading…" : selection.pairs.length === 1 ? "Upload 1 hidden test case" : `Upload ${selection.pairs.length} hidden test cases`}
          </Button>
        )}
        <Button variant="secondary" disabled={uploading} onClick={close}>
          {progress?.error ? "Close" : "Cancel"}
        </Button>
      </div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return <code className="rounded bg-surface-3 px-1 font-mono text-xs text-ink">{children}</code>;
}

function FilePicker({ label, disabled, onPick }: { label: string; disabled: boolean; onPick: (files: FileList | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-3">
      <Button variant="secondary" disabled={disabled} onClick={() => input.current?.click()}>
        <FolderUp aria-hidden="true" />
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={fileTypes}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          onPick(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}

function SidePicker({ label, count, disabled, onPick }: { label: string; count: number; disabled: boolean; onPick: (files: FileList | null) => void }) {
  return (
    <div className="rounded-lg border border-dashed border-rule-strong px-3 py-3">
      <p className="text-sm font-medium">
        {label} <span className="text-muted tabular-nums">({count === 1 ? "1 file" : `${count} files`})</span>
      </p>
      <FilePicker label={`Choose ${label.toLowerCase()}`} disabled={disabled} onPick={onPick} />
    </div>
  );
}
