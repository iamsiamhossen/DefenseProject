const storageKey = "kyau-internal-copies";
const maxEntries = 100;

function normalize(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`;
}

function load(): string[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]") as unknown;
    return Array.isArray(stored) ? stored.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

export function rememberCopied(text: string): void {
  const normalized = normalize(text);
  if (!normalized) {
    return;
  }

  const entries = [fingerprint(normalized), ...load().filter((entry) => entry !== fingerprint(normalized))].slice(0, maxEntries);
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(entries));
  } catch {
    return;
  }
}

export function wasCopiedHere(text: string): boolean {
  const normalized = normalize(text);
  return normalized === "" || load().includes(fingerprint(normalized));
}
