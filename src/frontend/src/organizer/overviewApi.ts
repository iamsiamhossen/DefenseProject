import { apiRequest } from "../api/client";
import type { JudgeQueue } from "./judgingApi";

export interface OrganizerOverview {
  pendingStudents: number;
  openClarifications: { contestId: string; title: string; open: number }[];
  judge: JudgeQueue;
}

export const overviewApi = {
  get: () => apiRequest<OrganizerOverview>("GET", "/api/organizer/overview"),
};
