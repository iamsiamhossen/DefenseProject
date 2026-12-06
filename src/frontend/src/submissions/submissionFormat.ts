const receivedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium", hourCycle: "h12" });

export function formatReceivedAt(iso: string): string {
  return receivedFormat.format(new Date(iso));
}

export function formatUsage(executionTimeMs: number | null, memoryKb: number | null): string {
  const parts = [
    executionTimeMs === null ? null : `${executionTimeMs.toLocaleString()} ms`,
    memoryKb === null ? null : `${(memoryKb / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`,
  ];
  return parts.filter(Boolean).join(", ");
}

export const editorLanguages: Record<string, string> = {
  c: "c",
  cpp17: "cpp",
  java: "java",
  python3: "python",
};
