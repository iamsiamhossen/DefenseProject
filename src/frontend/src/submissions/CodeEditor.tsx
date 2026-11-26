import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { useEffect, useRef } from "react";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

export interface CodeEditorProps {
  value: string;
  language: string;
  label: string;
  describedBy?: string;
  onChange: (value: string) => void;
}

export default function CodeEditor({ value, language, label, describedBy, onChange }: CodeEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const changed = useRef(onChange);

  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const instance = monaco.editor.create(container.current!, {
      value,
      language,
      ariaLabel: label,
      automaticLayout: true,
      fontFamily: "JetBrains Mono Variable, ui-monospace, monospace",
      fontSize: 14,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 4,
    });
    const subscription = instance.onDidChangeModelContent(() => changed.current(instance.getValue()));
    editor.current = instance;
    return () => {
      subscription.dispose();
      instance.getModel()?.dispose();
      instance.dispose();
      editor.current = null;
    };
  }, []);

  useEffect(() => {
    const model = editor.current?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  return <div ref={container} aria-describedby={describedBy} className="h-[28rem] overflow-hidden rounded-md border border-rule bg-surface" />;
}
