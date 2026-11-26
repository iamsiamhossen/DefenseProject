import type { CodeEditorProps } from "../submissions/CodeEditor";

export default function CodeEditorStub({ value, language, label, describedBy, onChange }: CodeEditorProps) {
  return (
    <textarea
      aria-label={label}
      aria-describedby={describedBy}
      data-language={language}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
