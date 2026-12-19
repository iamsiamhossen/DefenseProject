type FormatFunction = (source: string, fileName: string) => string;

export interface FormatterLoaders {
  clang: () => Promise<FormatFunction>;
  ruff: () => Promise<FormatFunction>;
}

export type FormatResult = { ok: true; code: string } | { ok: false; message: string };

const clangFileNames: Record<string, string> = { c: "main.c", cpp: "main.cpp", java: "Main.java" };

export const clangStyle = JSON.stringify({
  BasedOnStyle: "Google",
  IndentWidth: 4,
  ContinuationIndentWidth: 4,
  AccessModifierOffset: -4,
  ColumnLimit: 100,
  SortIncludes: "Never",
  FixNamespaceComments: false,
});

export const ruffOptions = { indent_style: "space", indent_width: 4 } as const;

export const syntaxErrorMessage = "Fix the syntax error first, then format.";
export const loadFailedMessage = "The formatter couldn't load. Check your connection and try again.";

export function canFormat(language: string): boolean {
  return language in clangFileNames || language === "python";
}

async function loadClang(): Promise<FormatFunction> {
  const module = await import("@wasm-fmt/clang-format/vite");
  await module.default();
  return (source, fileName) => module.format(source, fileName, clangStyle);
}

async function loadRuff(): Promise<FormatFunction> {
  const module = await import("@wasm-fmt/ruff_fmt/vite");
  await module.default();
  return (source, fileName) => module.format(source, fileName, ruffOptions);
}

const openers: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

export function findUnbalancedLine(code: string, language: string): number | null {
  const stack: { bracket: string; line: number }[] = [];
  let line = 1;
  let i = 0;
  const at = (offset: number) => code[i + offset] ?? "";

  const skipQuoted = (quote: string): boolean => {
    const start = line;
    i++;
    while (i < code.length) {
      const ch = code[i];
      if (ch === "\\") {
        if (code[i + 1] === "\n") {
          line++;
        }
        i += 2;
        continue;
      }
      if (ch === "\n") {
        line = start;
        return false;
      }
      i++;
      if (ch === quote) {
        return true;
      }
    }
    line = start;
    return false;
  };

  const skipUntil = (end: string): boolean => {
    while (i < code.length) {
      if (code.startsWith(end, i)) {
        i += end.length;
        return true;
      }
      if (code[i] === "\n") {
        line++;
      }
      i++;
    }
    return false;
  };

  while (i < code.length) {
    const ch = code[i];
    const digitSeparator = ch === "'" && language !== "java" && /^[0-9]/.test(previousToken(code, i));
    if (ch === "\n") {
      line++;
      i++;
    } else if (ch === "/" && at(1) === "/") {
      while (i < code.length && code[i] !== "\n") {
        i++;
      }
    } else if (ch === "/" && at(1) === "*") {
      const start = line;
      i += 2;
      if (!skipUntil("*/")) {
        return start;
      }
    } else if (language === "java" && code.startsWith('"""', i)) {
      const start = line;
      i += 3;
      if (!skipUntil('"""')) {
        return start;
      }
    } else if (language === "cpp" && ch === "R" && at(1) === '"' && !/[A-Za-z0-9_]/.test(code[i - 1] ?? "")) {
      const start = line;
      const open = code.indexOf("(", i + 2);
      if (open === -1) {
        return start;
      }
      const delimiter = code.slice(i + 2, open);
      i = open + 1;
      if (!skipUntil(`)${delimiter}"`)) {
        return start;
      }
    } else if ((ch === '"' || ch === "'") && !digitSeparator) {
      if (!skipQuoted(ch)) {
        return line;
      }
    } else if (ch === "(" || ch === "[" || ch === "{") {
      stack.push({ bracket: ch, line });
      i++;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      if (stack.pop()?.bracket !== openers[ch]) {
        return line;
      }
      i++;
    } else {
      i++;
    }
  }

  return stack.at(-1)?.line ?? null;
}

function previousToken(code: string, index: number): string {
  let start = index;
  while (start > 0 && /[A-Za-z0-9_.']/.test(code[start - 1] ?? "")) {
    start--;
  }
  return code.slice(start, index);
}

export function createCodeFormatter(loaders: FormatterLoaders = { clang: loadClang, ruff: loadRuff }) {
  const loaded: Partial<Record<keyof FormatterLoaders, Promise<FormatFunction>>> = {};

  const formatter = (kind: keyof FormatterLoaders) => {
    loaded[kind] ??= loaders[kind]().catch((error: unknown) => {
      delete loaded[kind];
      throw error;
    });
    return loaded[kind];
  };

  return async function formatCode(language: string, code: string): Promise<FormatResult> {
    if (!canFormat(language)) {
      return { ok: false, message: "Formatting isn't available for this language." };
    }

    const python = language === "python";
    if (!python) {
      const line = findUnbalancedLine(code, language);
      if (line !== null) {
        return { ok: false, message: `Fix the syntax error near line ${line}, then format.` };
      }
    }

    let format: FormatFunction;
    try {
      format = await formatter(python ? "ruff" : "clang");
    } catch {
      return { ok: false, message: loadFailedMessage };
    }

    try {
      return { ok: true, code: format(code, python ? "main.py" : (clangFileNames[language] ?? "main.cpp")) };
    } catch {
      return { ok: false, message: syntaxErrorMessage };
    }
  };
}

export const formatCode = createCodeFormatter();
