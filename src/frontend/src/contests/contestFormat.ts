import type { ContestMode, ContestPhase, ContestSummary } from "./contestsApi";

const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: "h12" });

export const phaseLabels: Record<ContestPhase, string> = {
  Draft: "Draft",
  Published: "Upcoming",
  Running: "Running",
  Ended: "Ended",
  Finalized: "Results final",
};

export const modeLabels: Record<ContestMode, string> = {
  Individual: "Individual",
  Team: "Teams of 1–3",
};

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function registrationStatus(contest: ContestSummary, now: Date = new Date()): string {
  if (contest.isRegistrationOpen) {
    return `Registration open until ${formatDateTime(contest.registrationClosesAt)}`;
  }

  if (now < new Date(contest.registrationOpensAt)) {
    return `Registration opens ${formatDateTime(contest.registrationOpensAt)}`;
  }

  return "Registration closed";
}

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export const contestTimeZone = "Asia/Dhaka";

export const contestTimeZoneLabel = "Bangladesh time (Asia/Dhaka, UTC+6)";

const dhakaOffsetMinutes = 6 * 60;

export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const pad = (value: number) => String(value).padStart(2, "0");

export function to12Hour(hour: number): { hour: number; period: "AM" | "PM" } {
  return { hour: hour % 12 === 0 ? 12 : hour % 12, period: hour < 12 ? "AM" : "PM" };
}

export function from12Hour(hour: number, period: "AM" | "PM"): number {
  return (hour % 12) + (period === "PM" ? 12 : 0);
}

export function formatWallTime({ year, month, day, hour, minute }: WallTime): string {
  const clock = to12Hour(hour);
  return `${year}-${pad(month)}-${pad(day)} ${pad(clock.hour)}:${pad(minute)} ${clock.period}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseWallTime(text: string): WallTime | null {
  const match = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+|T)(\d{1,2}):(\d{2})\s*(?:([ap])\.?\s*m\.?)?\s*$/i.exec(text);
  if (!match) {
    return null;
  }

  const [year, month, day, rawHour, minute] = match.slice(1, 6).map(Number) as [number, number, number, number, number];
  const period = match[6]?.toUpperCase();
  const validHour = period ? rawHour >= 1 && rawHour <= 12 : rawHour <= 23;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || !validHour || minute > 59) {
    return null;
  }

  const hour = period ? from12Hour(rawHour, period === "P" ? "PM" : "AM") : rawHour;
  return { year, month, day, hour, minute };
}

export function toDhakaWallTime(iso: string): WallTime {
  const shifted = new Date(new Date(iso).getTime() + dhakaOffsetMinutes * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function toDhakaInput(iso: string | null): string {
  return iso ? formatWallTime(toDhakaWallTime(iso)) : "";
}

export function fromDhakaInput(text: string): string | null {
  const wall = parseWallTime(text);
  if (!wall) {
    return null;
  }

  return new Date(Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute) - dhakaOffsetMinutes * 60_000).toISOString();
}

const dhakaFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h12",
  timeZone: contestTimeZone,
});

export function formatDhakaDateTime(iso: string): string {
  return dhakaFormat.format(new Date(iso));
}
