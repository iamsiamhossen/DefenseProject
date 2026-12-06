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

export type RegistrationStatus = "Active" | "Withdrawn" | "Disqualified";

export interface MyParticipation {
  kind: ParticipationKind;
  registeredAt: string | null;
  team: MyTeam | null;
  status?: RegistrationStatus | null;
  statusReason?: string | null;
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
};
