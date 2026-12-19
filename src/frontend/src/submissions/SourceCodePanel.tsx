import { useId } from "react";
import { CopyButton } from "../components/CopyButton";

interface SourceCodePanelProps {
  sourceCode: string | null;
  hiddenMessage?: string;
  className?: string;
}

export function SourceCodePanel({ sourceCode, hiddenMessage, className = "" }: SourceCodePanelProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={`overflow-hidden rounded-xl border border-code-rule bg-code text-code-ink shadow-[var(--shadow-card)] ${className}`}>
      <div className="flex items-center justify-between border-b border-code-rule bg-code-strong/5 py-1.5 pr-2 pl-4">
        <h2 id={headingId} className="text-sm font-bold">
          Source code
        </h2>
        {sourceCode !== null && <CopyButton text={sourceCode} label="Copy source code" />}
      </div>
      {sourceCode === null ? (
        <p className="px-4 py-6 text-sm text-code-ink/75">{hiddenMessage}</p>
      ) : (
        <pre className="max-h-[36rem] overflow-auto px-4 py-3 font-mono text-sm">{sourceCode}</pre>
      )}
    </section>
  );
}
