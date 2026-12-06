import { apiRequest } from "../api/client";

export interface NoticeSummary {
  id: string;
  title: string;
  author: string;
  publishedAt: string;
  updatedAt: string | null;
  isPinned: boolean;
}

export interface Notice extends NoticeSummary {
  body: string;
}

export interface NoticeInput {
  title: string;
  body: string;
}

const organizerNotices = "/api/organizer/notices";

export const noticesApi = {
  list: () => apiRequest<NoticeSummary[]>("GET", "/api/notices"),
  get: (id: string) => apiRequest<Notice>("GET", `/api/notices/${encodeURIComponent(id)}`),
  publish: (input: NoticeInput) => apiRequest<Notice>("POST", organizerNotices, input),
  edit: (id: string, input: NoticeInput) => apiRequest<Notice>("PUT", `${organizerNotices}/${encodeURIComponent(id)}`, input),
  remove: (id: string) => apiRequest<void>("DELETE", `${organizerNotices}/${encodeURIComponent(id)}`),
  setPinned: (id: string, pinned: boolean) =>
    apiRequest<Notice>("POST", `${organizerNotices}/${encodeURIComponent(id)}/${pinned ? "pin" : "unpin"}`),
};
