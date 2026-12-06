import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { readTextFile } from "./testFiles";

const textFileTypes = ".in,.inp,.input,.out,.ans,.a,.output,.sol,.txt,text/plain";

export function LoadFileButton({ label, onLoad }: { label: string; onLoad: (text: string, fileName: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(file: File | undefined) {
    if (!file) {
      return;
    }

    setError(null);
    try {
      onLoad(await readTextFile(file), file.name);
    } catch {
      setError(`Couldn't read ${file.name}.`);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-md border border-rule-strong bg-surface px-2 py-1 text-xs font-medium text-ink-soft hover:bg-surface-2"
      >
        <FileUp aria-hidden="true" className="size-3.5" />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={textFileTypes}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void load(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
