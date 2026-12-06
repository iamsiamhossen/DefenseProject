import { isStarterCode } from "./codeTemplates";

const prefix = "kyau.codeDraft";

const languageKey = (contestId: string, problemId: string) => `${prefix}:${contestId}:${problemId}`;
const codeKey = (contestId: string, problemId: string, language: string) => `${languageKey(contestId, problemId)}:${language}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    return;
  }
}

export function loadDraft(contestId: string, problemId: string, language: string): string | null {
  return read(codeKey(contestId, problemId, language));
}

export function lastDraftLanguage(contestId: string, problemId: string): string | null {
  return read(languageKey(contestId, problemId));
}

export function saveDraft(contestId: string, problemId: string, language: string, sourceCode: string) {
  write(languageKey(contestId, problemId), language);
  write(codeKey(contestId, problemId, language), sourceCode.trim() === "" || isStarterCode(sourceCode) ? null : sourceCode);
}
