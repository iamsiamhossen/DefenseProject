import { Download, FileText, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { FieldErrors } from "../components/Field";
import { TextArea } from "../components/TextField";
import { LoadFileButton } from "./LoadFileButton";

export const largeTextThreshold = 100_000;

function formatSize(characters: number): string {
  return characters < 1024 * 1024 ? `${(characters / 1024).toFixed(1)} KB` : `${(characters / 1024 / 1024).toFixed(2)} MB`;
}

interface TestDataFieldProps {
  label: string;
  fileLabel: string;
  value: string;
  onChange: (value: string) => void;
  errors?: string[];
  maxLength?: number;
  rows?: number;
}

export function TestDataField({ label, fileLabel, value, onChange, errors = [], maxLength, rows = 8 }: TestDataFieldProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const errorId = useId();
  const large = value.length > largeTextThreshold;
  const summary = useMemo(() => {
    if (!large) {
      return null;
    }

    let lines = 1;
    for (let index = value.indexOf("\n"); index !== -1 && index < value.length - 1; index = value.indexOf("\n", index + 1)) {
      lines += 1;
    }

    return { lines, preview: value.slice(0, 400).split("\n").slice(0, 6).join("\n") };
  }, [large, value]);

  function download() {
    const url = URL.createObjectURL(new Blob([value], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName ?? `${label.toLowerCase().replace(/\s+/g, "-")}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const loadButton = (
    <LoadFileButton
      label={fileLabel}
      onLoad={(text, name) => {
        setFileName(name);
        onChange(text);
      }}
    />
  );

  if (!large || !summary) {
    return (
      <div>
        <TextArea label={label} monospace rows={rows} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} errors={errors} />
        <div className="mt-2">{loadButton}</div>
      </div>
    );
  }

  return (
    <div role="group" aria-label={label}>
      <p className="text-sm font-medium">{label}</p>
      <div className={`mt-1.5 rounded-lg border bg-surface-2 px-3 py-3 ${errors.length > 0 ? "border-danger" : "border-rule-strong"}`}>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <FileText aria-hidden="true" className="size-4 text-muted" />
          <span className="font-medium">{fileName ?? "Large test data"}</span>
          <span className="text-muted tabular-nums">
            {formatSize(value.length)}, {summary.lines.toLocaleString()} {summary.lines === 1 ? "line" : "lines"}
          </span>
        </p>
        <pre className="mt-2 max-h-28 overflow-hidden rounded-md bg-code px-2.5 py-2 font-mono text-xs text-code-ink">{summary.preview}…</pre>
        <p className="mt-2 text-xs text-muted">Too large to edit here. It will be saved exactly as loaded.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {loadButton}
          <button type="button" onClick={download} className="inline-flex items-center gap-1.5 rounded-md border border-rule-strong bg-surface px-2 py-1 text-xs font-medium text-ink-soft hover:bg-surface-2">
            <Download aria-hidden="true" className="size-3.5" />
            Download
          </button>
          <button
            type="button"
            onClick={() => {
              setFileName(null);
              onChange("");
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-rule-strong bg-surface px-2 py-1 text-xs font-medium text-ink-soft hover:bg-surface-2"
          >
            <X aria-hidden="true" className="size-3.5" />
            Clear
          </button>
        </div>
      </div>
      <FieldErrors id={errorId} errors={errors} />
    </div>
  );
}
