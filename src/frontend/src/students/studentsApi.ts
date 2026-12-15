import { apiRequest } from "../api/client";
import type { ContestHistoryItem } from "../history/historyApi";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";

export interface StudentRow {
  id: string;
  fullName: string;
  studentId: string | null;
  batch: string | null;
  department: string | null;
  approvalStatus: ApprovalStatus;
  isDisabled: boolean;
  lockedUntil: string | null;
}

export interface StudentList {
  students: StudentRow[];
  batches: string[];
  pending: number;
  approved: number;
  rejected: number;
}

export interface StudentStats {
  contestsParticipated: number;
  problemsSolved: number;
  teamProblemsSolved: number;
  totalSubmissions: number;
  judgedSubmissions: number;
  acceptedSubmissions: number;
}

export interface StudentProfile {
  id: string;
  fullName: string;
  studentId: string | null;
  batch: string | null;
  department: string | null;
  approvalStatus: ApprovalStatus;
  approvalReason: string | null;
  approvalChangedAt: string | null;
  disabledAt: string | null;
  stats: StudentStats;
  recentContests: ContestHistoryItem[];
}

export interface StudentFilters {
  search?: string;
  batch?: string;
  status?: ApprovalStatus;
}

export interface TemporaryPassword {
  password: string;
}

function listQuery({ search, batch, status }: StudentFilters): string {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set("search", search.trim());
  }

  if (batch) {
    params.set("batch", batch);
  }

  if (status) {
    params.set("status", status);
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

const base = "/api/organizer/students";

export const studentsApi = {
  list: (filters: StudentFilters) => apiRequest<StudentList>("GET", `${base}${listQuery(filters)}`),
  profile: (id: string) => apiRequest<StudentProfile>("GET", `${base}/${encodeURIComponent(id)}`),
  approve: (id: string) => apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/approve`),
  reject: (id: string, reason: string) => apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/reject`, { reason }),
  correctStudentId: (id: string, studentId: string) =>
    apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/student-id`, { studentId }),
  disable: (id: string) => apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/disable`),
  enable: (id: string) => apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/enable`),
  unlock: (id: string) => apiRequest<StudentProfile>("POST", `${base}/${encodeURIComponent(id)}/unlock`),
  remove: (id: string) => apiRequest<void>("DELETE", `${base}/${encodeURIComponent(id)}`),
  setTemporaryPassword: (id: string) => apiRequest<TemporaryPassword>("POST", `${base}/${encodeURIComponent(id)}/temporary-password`),
  myProfile: () => apiRequest<StudentProfile>("GET", "/api/me/profile"),
};

export function acceptanceRate({ judgedSubmissions, acceptedSubmissions }: StudentStats): string {
  return judgedSubmissions === 0 ? "–" : `${Math.round((acceptedSubmissions / judgedSubmissions) * 100)}%`;
}
