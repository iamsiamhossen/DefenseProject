import { apiRequest } from "../api/client";

export interface OrganizerActivity {
  clarificationsAnswered: number;
  studentsReviewed: number;
  participantActions: number;
  submissionsCancelled: number;
  accountsDisabled: number;
  pendingStudents: number;
  contests: { draft: number; upcoming: number; running: number; ended: number; finalized: number };
}

export interface OrganizerProfile {
  id: string;
  fullName: string;
  email: string | null;
  designation: string | null;
  department: string | null;
  phone: string | null;
  activity: OrganizerActivity;
}

export interface OrganizerProfileDetails {
  fullName: string;
  designation: string;
  department: string;
  phone: string;
}

export interface OrganizerTeamMember {
  id: string;
  fullName: string;
  email: string | null;
  designation: string | null;
  department: string | null;
  phone: string | null;
}

export const organizerProfileApi = {
  get: () => apiRequest<OrganizerProfile>("GET", "/api/organizer/me"),
  update: (details: OrganizerProfileDetails) => apiRequest<OrganizerProfile>("PUT", "/api/organizer/me", details),
  team: () => apiRequest<OrganizerTeamMember[]>("GET", "/api/organizer/team"),
};
