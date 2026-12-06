import { apiRequest } from "../api/client";
import type { RegistrationStatus } from "../participation/participationApi";

export type { RegistrationStatus };

export type ParticipantAction = "withdraw" | "disqualify" | "reinstate";

export interface ParticipantMember {
  fullName: string;
  studentId: string | null;
  isLeader: boolean;
}

export interface Participant {
  registrationId: string;
  name: string;
  studentId: string | null;
  teamId: string | null;
  members: ParticipantMember[];
  registeredAt: string;
  status: RegistrationStatus;
  statusReason: string | null;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  submissionCount: number;
  solvedCount: number;
  signals: ParticipantSignals;
}

export interface ParticipantSignals {
  fullscreenExits: number;
  externalPastes: number;
  windowLeaves: number;
  windowAwaySeconds: number;
  awayNow: boolean;
}

export function formatAwayTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function signalLabels(signals: ParticipantSignals): string[] {
  return [
    signals.awayNow ? "Away now" : null,
    signals.windowLeaves > 0 ? `Left the window ×${signals.windowLeaves} (${formatAwayTime(signals.windowAwaySeconds)})` : null,
    signals.fullscreenExits > 0 ? `Left full screen ×${signals.fullscreenExits}` : null,
    signals.externalPastes > 0 ? `External paste ×${signals.externalPastes}` : null,
  ].filter((label): label is string => label !== null);
}

export const participantReasonLimit = 500;

const participants = (contestId: string) => `/api/organizer/contests/${encodeURIComponent(contestId)}/participants`;

export const participantsApi = {
  list: (contestId: string, search: string) =>
    apiRequest<Participant[]>("GET", search.trim() ? `${participants(contestId)}?search=${encodeURIComponent(search.trim())}` : participants(contestId)),
  change: (contestId: string, registrationId: string, action: ParticipantAction, reason: string) =>
    apiRequest<void>("POST", `${participants(contestId)}/${encodeURIComponent(registrationId)}/${action}`, { reason }),
};
