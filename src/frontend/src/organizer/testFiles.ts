import { readZip, type NamedBlob } from "./zipReader";

export type { NamedBlob } from "./zipReader";

export function readTextFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file."));
    reader.readAsText(file);
  });
}

export function isZip(file: File): boolean {
  return file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip" || file.type === "application/x-zip-compressed";
}

export async function expandFiles(files: File[]): Promise<NamedBlob[]> {
  const expanded: NamedBlob[] = [];
  for (const file of files) {
    if (isZip(file)) {
      expanded.push(...(await readZip(file)));
    } else {
      expanded.push({ name: file.webkitRelativePath || file.name, blob: file });
    }
  }

  return expanded;
}

const inputExtensions = new Set(["in", "inp", "input"]);
const outputExtensions = new Set(["out", "ans", "a", "output", "sol", "ok", "expected"]);
const textExtensions = new Set(["txt", "dat", ""]);
const inputWords = new Set(["in", "inp", "input", "inputs"]);
const outputWords = new Set(["out", "output", "outputs", "ans", "answer", "answers", "expected", "sol", "solution", "ok"]);

type Role = "input" | "output";

function tokens(text: string): string[] {
  return text.split(/[^a-z0-9]+|(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/).filter(Boolean);
}

export function classifyTestFile(path: string): { key: string; role: Role } | null {
  const parts = path.toLowerCase().replace(/\\/g, "/").split("/");
  const fileName = parts.pop() ?? "";
  const dot = fileName.lastIndexOf(".");
  const extension = dot > 0 ? fileName.slice(dot + 1) : "";
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;

  let role: Role | null = inputExtensions.has(extension) ? "input" : outputExtensions.has(extension) ? "output" : null;
  if (!role && !textExtensions.has(extension) && !/^\d+$/.test(extension)) {
    return null;
  }

  const words = tokens(stem);
  if (!role) {
    const index = words.findIndex((word) => inputWords.has(word) || outputWords.has(word));
    if (index >= 0) {
      role = inputWords.has(words[index]!) ? "input" : "output";
      words.splice(index, 1);
    }
  }

  if (!role) {
    for (const folder of [...parts].reverse()) {
      const folderWords = tokens(folder);
      if (folderWords.some((word) => inputWords.has(word))) {
        role = "input";
        break;
      }

      if (folderWords.some((word) => outputWords.has(word))) {
        role = "output";
        break;
      }
    }
  }

  if (!role && extension === "") {
    role = "input";
  }

  if (!role) {
    return null;
  }

  return { key: words.join("-") || "test", role };
}

export interface TestFilePair {
  name: string;
  input: NamedBlob;
  output: NamedBlob;
}

export interface PairedTestFiles {
  pairs: TestFilePair[];
  unmatched: NamedBlob[];
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function pairTestFiles(files: NamedBlob[]): PairedTestFiles {
  const byKey = new Map<string, { input?: NamedBlob; output?: NamedBlob; extra: NamedBlob[] }>();
  const unmatched: NamedBlob[] = [];

  for (const file of files) {
    const found = classifyTestFile(file.name);
    if (!found) {
      unmatched.push(file);
      continue;
    }

    const entry = byKey.get(found.key) ?? { extra: [] };
    if (entry[found.role]) {
      entry.extra.push(file);
    } else {
      entry[found.role] = file;
    }

    byKey.set(found.key, entry);
  }

  const pairs: TestFilePair[] = [];
  for (const [key, entry] of byKey) {
    unmatched.push(...entry.extra);
    if (entry.input && entry.output) {
      pairs.push({ name: key, input: entry.input, output: entry.output });
    } else {
      unmatched.push(...[entry.input, entry.output].filter((file): file is NamedBlob => file !== undefined));
    }
  }

  pairs.sort((a, b) => byName(a.name, b.name));
  return { pairs, unmatched };
}

export function pairInOrder(inputs: NamedBlob[], outputs: NamedBlob[]): PairedTestFiles {
  const sortedInputs = [...inputs].sort((a, b) => byName(a.name, b.name));
  const sortedOutputs = [...outputs].sort((a, b) => byName(a.name, b.name));
  const count = Math.min(sortedInputs.length, sortedOutputs.length);
  const pairs = Array.from({ length: count }, (_, index) => ({
    name: String(index + 1),
    input: sortedInputs[index]!,
    output: sortedOutputs[index]!,
  }));
  return { pairs, unmatched: [...sortedInputs.slice(count), ...sortedOutputs.slice(count)] };
}
