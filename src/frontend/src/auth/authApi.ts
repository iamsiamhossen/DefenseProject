import { apiRequest } from "../api/client";
import type { ApprovalStatus } from "../students/studentsApi";

export type Role = "Student" | "Organizer";

export interface CurrentUser {
  id: string;
  email: string | null;
  fullName: string;
  studentId: string | null;
  batch: string | null;
  department: string | null;
  approvalStatus: ApprovalStatus | null;
  approvalReason: string | null;
  roles: Role[];
  mustChangePassword: boolean;
}

export interface StudentRegistration {
  fullName: string;
  studentId: string;
  batch: string;
  department: string;
  password: string;
}

export const authApi = {
  me: () => apiRequest<CurrentUser>("GET", "/api/auth/me"),
  login: (identifier: string, password: string) => apiRequest<CurrentUser>("POST", "/api/auth/login", { identifier, password }),
  logout: () => apiRequest<void>("POST", "/api/auth/logout"),
  register: (registration: StudentRegistration) => apiRequest<CurrentUser>("POST", "/api/auth/register", registration),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<void>("POST", "/api/auth/change-password", { currentPassword, newPassword }),
};
