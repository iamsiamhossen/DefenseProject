import type { Participant } from "./participantsApi";

const headers = ["Name", "Type", "Student ID", "Members", "Status", "Reason", "Registered at", "Submissions", "Solved", "Window leaves", "Time away (seconds)", "Full screen exits", "External pastes"];

export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function participantsCsv(rows: Participant[]): string {
  const lines = rows.map((p) =>
    [
      p.name,
      p.teamId ? "Team" : "Individual",
      p.studentId ?? "",
      p.members.map((m) => `${m.fullName}${m.studentId ? ` (${m.studentId})` : ""}${m.isLeader ? " [leader]" : ""}`).join("; "),
      p.status,
      p.statusReason ?? "",
      p.registeredAt,
      p.submissionCount,
      p.solvedCount,
      p.signals.windowLeaves,
      p.signals.windowAwaySeconds,
      p.signals.fullscreenExits,
      p.signals.externalPastes,
    ]
      .map(csvCell)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\r\n") + "\r\n";
}

export function downloadCsv(fileName: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
