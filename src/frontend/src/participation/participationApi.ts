import { apiRequest } from "../api/client";

export type ParticipationKind = "None" | "Individual" | "Team";

export interface TeamMemberView {
  userId: string;
  fullName: string;
  isLeader: boolean;
  joinedAt: string;
}

export interface MyTeam {
  id: string;
  name: string;
  isLeader: boolean;
  inviteCode: string | null;
  members: TeamMemberView[];
}

export interface MyParticipation {
  kind: ParticipationKind;
  registeredAt: string | null;
  team: MyTeam | null;
}

export interface RegisteredIndividual {
  registrationId: string;
  fullName: string;
  studentId: string | null;
  registeredAt: string;
}

export interface RegisteredTeam {
  registrationId: string;
  teamId: string;
  name: string;
  registeredAt: string;
  members: { fullName: string; studentId: string | null; isLeader: boolean }[];
}

export interface ContestRegistrations {
  individuals: RegisteredIndividual[];
  teams: RegisteredTeam[];
}

const base = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}`;

export const participationApi = {
  get: (contestId: string) => apiRequest<MyParticipation>("GET", `${base(contestId)}/participation`),
  register: (contestId: string) => apiRequest<MyParticipation>("POST", `${base(contestId)}/registration`),
  withdraw: (contestId: string) => apiRequest<MyParticipation>("DELETE", `${base(contestId)}/registration`),
  createTeam: (contestId: string, name: string) => apiRequest<MyParticipation>("POST", `${base(contestId)}/teams`, { name }),
  joinTeam: (contestId: string, inviteCode: string) => apiRequest<MyParticipation>("POST", `${base(contestId)}/teams/join`, { inviteCode }),
  leave: (contestId: string) => apiRequest<MyParticipation>("POST", `${base(contestId)}/team/leave`),
  removeMember: (contestId: string, userId: string) =>
    apiRequest<MyParticipation>("DELETE", `${base(contestId)}/team/members/${encodeURIComponent(userId)}`),
  transferLeadership: (contestId: string, userId: string) => apiRequest<MyParticipation>("POST", `${base(contestId)}/team/leader`, { userId }),
  disband: (contestId: string) => apiRequest<MyParticipation>("DELETE", `${base(contestId)}/team`),
  registrations: (contestId: string) =>
    apiRequest<ContestRegistrations>("GET", `/api/organizer/contests/${encodeURIComponent(contestId)}/registrations`),
};
