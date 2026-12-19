import { CircleAlert, LoaderCircle, Maximize2, Minimize2, Minus, Plus, RotateCcw, WandSparkles } from "lucide-react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { useEffect, useRef, useState } from "react";
import { currentTheme } from "../layout/theme";
import { rememberCopied, wasCopiedHere } from "../signals/internalClipboard";
import { canFormat, formatCode } from "./codeFormatter";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

const syntaxRules: monaco.editor.ITokenThemeRule[] = [
  { token: "keyword", foreground: "FF7B72" },
  { token: "type", foreground: "79C0FF" },
  { token: "string", foreground: "A5D6FF" },
  { token: "number", foreground: "F2CC60" },
  { token: "comment", foreground: "8B949E", fontStyle: "italic" },
  { token: "keyword.directive", foreground: "FF7B72" },
  { token: "identifier.function", foreground: "D2A8FF" },
];

monaco.editor.defineTheme("kyau-light", {
  base: "vs",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#ffffff",
    "editor.lineHighlightBackground": "#f3f5f7",
    "editor.lineHighlightBorder": "#e8ecf0",
    "editorLineNumber.foreground": "#6b7482",
    "editorLineNumber.activeForeground": "#0b1220",
  },
});
monaco.editor.defineTheme("kyau-dark", {
  base: "vs-dark",
  inherit: true,
  rules: syntaxRules,
  colors: {
    "editor.background": "#141a23",
    "editor.foreground": "#c9d1d9",
    "editorLineNumber.foreground": "#8b96a6",
    "editorLineNumber.activeForeground": "#e8ecf2",
    "editor.lineHighlightBackground": "#1a212c",
    "editorCursor.foreground": "#5cc785",
  },
});

const editorTheme = () => (currentTheme() === "dark" ? "kyau-dark" : "kyau-light");

const fontSizeKey = "kyau-editor-font-size";
const minFontSize = 11;
const maxFontSize = 24;

function storedFontSize(): number {
  const stored = Number(localStorage.getItem(fontSizeKey));
  return stored >= minFontSize && stored <= maxFontSize ? stored : 14;
}

function placeCursor(instance: monaco.editor.IStandaloneCodeEditor, model: monaco.editor.ITextModel) {
  for (let line = 1; line <= model.getLineCount(); line++) {
    const text = model.getLineContent(line);
    if (text.length > 0 && text.trim() === "") {
      instance.setPosition({ lineNumber: line, column: text.length + 1 });
      return;
    }
    if (text.trim() === "pass") {
      instance.setSelection(new monaco.Selection(line, text.indexOf("pass") + 1, line, text.length + 1));
      return;
    }
  }
  const last = model.getLineCount();
  instance.setPosition({ lineNumber: last, column: model.getLineMaxColumn(last) });
}

export interface CodeEditorProps {
  value: string;
  language: string;
  label: string;
  fileName?: string;
  describedBy?: string;
  className?: string;
  onChange: (value: string) => void;
  onReset?: () => void;
  onExternalPaste?: () => void;
}

export default function CodeEditor({ value, language, label, fileName, describedBy, className = "h-[28rem]", onChange, onReset, onExternalPaste }: CodeEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const changed = useRef(onChange);
  const pasted = useRef(onExternalPaste);
  const currentLanguage = useRef(language);
  const formatDocument = useRef<() => Promise<void>>(async () => undefined);
  const [fontSize, setFontSize] = useState(storedFontSize);
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState<monaco.IPosition>({ lineNumber: 1, column: 1 });
  const [formatting, setFormatting] = useState(false);
  const [formatProblem, setFormatProblem] = useState<string | null>(null);

  useEffect(() => {
    changed.current = onChange;
    pasted.current = onExternalPaste;
  }, [onChange]);

  useEffect(() => {
    const instance = monaco.editor.create(container.current!, {
      value,
      language,
      ariaLabel: label,
      automaticLayout: true,
      fontFamily: "ui-monospace, SFMono-Regular, \"SF Mono\", Menlo, Consolas, \"Liberation Mono\", monospace",
      fontSize: storedFontSize(),
      lineHeight: 1.6,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 4,
      padding: { top: 12, bottom: 12 },
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: false, bracketPairsHorizontal: false, highlightActiveBracketPair: false, highlightActiveIndentation: false, indentation: true },
      cursorBlinking: "smooth",
      cursorSmoothCaretAnimation: "on",
      smoothScrolling: true,
      renderLineHighlight: "all",
      stickyScroll: { enabled: true },
      autoClosingBrackets: "always",
      autoClosingQuotes: "always",
      matchBrackets: "always",
      folding: true,
      showFoldingControls: "mouseover",
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      overviewRulerBorder: false,
      theme: editorTheme(),
    });
    const subscription = instance.onDidChangeModelContent(() => {
      setFormatProblem(null);
      changed.current(instance.getValue());
    });
    let disposed = false;
    let busy = false;
    formatDocument.current = async () => {
      const model = instance.getModel();
      const formatLanguage = currentLanguage.current;
      if (!model || busy || !canFormat(formatLanguage)) {
        return;
      }

      const source = model.getValue();
      const version = model.getAlternativeVersionId();
      busy = true;
      setFormatting(true);
      setFormatProblem(null);
      const result = await formatCode(formatLanguage, source);
      busy = false;
      if (disposed) {
        return;
      }

      setFormatting(false);
      if (model.getAlternativeVersionId() !== version) {
        setFormatProblem("The code changed while formatting. Try again.");
      } else if (!result.ok) {
        setFormatProblem(result.message);
      } else if (result.code !== source) {
        const cursor = instance.getPosition();
        instance.pushUndoStop();
        instance.executeEdits("format", [{ range: model.getFullModelRange(), text: result.code }]);
        instance.pushUndoStop();
        if (cursor) {
          instance.setPosition(model.validatePosition(cursor));
        }
      }
      instance.focus();
    };
    const formatAction = instance.addAction({
      id: "kyau.formatCode",
      label: "Format code",
      keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF],
      contextMenuGroupId: "1_modification",
      run: () => formatDocument.current(),
    });
    const pasteWatcher = instance.onDidPaste((event) => {
      const pastedText = instance.getModel()?.getValueInRange(event.range) ?? "";
      if (pasted.current && !wasCopiedHere(pastedText)) {
        pasted.current();
      }
    });
    const rememberSelection = () => {
      const model = instance.getModel();
      const selections = instance.getSelections() ?? [];
      if (!model) {
        return;
      }

      const text = selections.every((selection) => selection.isEmpty())
        ? selections.map((selection) => model.getLineContent(selection.startLineNumber)).join(model.getEOL())
        : selections.map((selection) => model.getValueInRange(selection)).join(model.getEOL());
      rememberCopied(text);
    };
    const host = container.current!;
    host.addEventListener("copy", rememberSelection, true);
    host.addEventListener("cut", rememberSelection, true);
    const cursor = instance.onDidChangeCursorPosition((event) => setPosition(event.position));
    const model = instance.getModel();
    if (model) {
      placeCursor(instance, model);
    }
    const themeWatcher = new MutationObserver(() => monaco.editor.setTheme(editorTheme()));
    themeWatcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    editor.current = instance;
    return () => {
      disposed = true;
      formatAction.dispose();
      themeWatcher.disconnect();
      subscription.dispose();
      pasteWatcher.dispose();
      host.removeEventListener("copy", rememberSelection, true);
      host.removeEventListener("cut", rememberSelection, true);
      cursor.dispose();
      instance.getModel()?.dispose();
      instance.dispose();
      editor.current = null;
    };
  }, []);

  useEffect(() => {
    currentLanguage.current = language;
    setFormatProblem(null);
    const model = editor.current?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  useEffect(() => {
    const instance = editor.current;
    const model = instance?.getModel();
    if (!instance || !model || model.getValue() === value) {
      return;
    }

    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null);
    placeCursor(instance, model);
    instance.focus();
  }, [value]);

  useEffect(() => {
    editor.current?.updateOptions({ fontSize });
    localStorage.setItem(fontSizeKey, String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    if (!expanded) {
      return;
    }

    const exit = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".monaco-editor .suggest-widget.visible, .monaco-editor .find-widget.visible")) {
        setExpanded(false);
      }
    };
    document.addEventListener("keydown", exit);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", exit);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  const toolButton =
    "inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4";

  return (
    <div className={expanded ? "fixed inset-0 z-50 flex flex-col bg-surface" : "flex flex-col bg-surface"}>
      <div className="flex items-center gap-2 border-b border-rule bg-surface-2 px-2 py-1">
        <span className="rounded-md border border-rule bg-surface px-2.5 py-0.5 font-mono text-xs text-ink-soft">{fileName ?? "solution"}</span>
        <span className="ml-auto mr-1 hidden font-mono text-xs text-muted tabular-nums sm:inline" aria-hidden="true">
          Ln {position.lineNumber}, Col {position.column}
        </span>
        {canFormat(language) && (
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted transition-colors hover:bg-surface-3 hover:text-ink disabled:cursor-wait disabled:opacity-60 [&_svg]:size-4"
            title="Format code (Shift+Alt+F)"
            aria-keyshortcuts="Shift+Alt+F"
            disabled={formatting}
            onClick={() => void formatDocument.current()}
          >
            {formatting ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <WandSparkles aria-hidden="true" />}
            {formatting ? "Formatting…" : "Format"}
          </button>
        )}
        <div role="group" aria-label="Font size" className="flex items-center">
          <button type="button" className={toolButton} aria-label="Smaller font" title="Smaller font" disabled={fontSize <= minFontSize} onClick={() => setFontSize((size) => size - 1)}>
            <Minus aria-hidden="true" />
          </button>
          <span className="w-7 text-center font-mono text-xs text-muted tabular-nums" aria-live="polite">
            {fontSize}
          </span>
          <button type="button" className={toolButton} aria-label="Larger font" title="Larger font" disabled={fontSize >= maxFontSize} onClick={() => setFontSize((size) => size + 1)}>
            <Plus aria-hidden="true" />
          </button>
        </div>
        {onReset && (
          <button type="button" className={toolButton} aria-label="Reset to starter code" title="Reset to starter code" onClick={onReset}>
            <RotateCcw aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={toolButton}
          aria-label={expanded ? "Exit full screen" : "Full screen"}
          aria-pressed={expanded}
          title={expanded ? "Exit full screen (Esc)" : "Full screen"}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </button>
      </div>
      <div aria-live="polite">
        {formatProblem && (
          <p className="flex items-center gap-2 border-b border-rule bg-surface-2 px-3 py-1.5 text-xs text-danger [&_svg]:size-4 [&_svg]:shrink-0">
            <CircleAlert aria-hidden="true" />
            {formatProblem}
          </p>
        )}
      </div>
      <div ref={container} aria-describedby={describedBy} className={`overflow-hidden ${expanded ? "min-h-0 flex-1" : className}`} />
    </div>
  );
}
