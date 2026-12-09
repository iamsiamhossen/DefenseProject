import { apiRequest } from "../api/client";

export type SignalKind = "FullscreenExit" | "ExternalPaste" | "WindowLeave" | "ContestOpened";

const base = (contestId: string) => `/api/contests/${encodeURIComponent(contestId)}/signals`;

export const signalsApi = {
  report: (contestId: string, kind: SignalKind) => apiRequest<{ id: string | null }>("POST", base(contestId), { kind }),
  endWindowLeave: (contestId: string, signalId: string, keepalive = false) =>
    apiRequest<void>("POST", `${base(contestId)}/${encodeURIComponent(signalId)}/end`, undefined, { keepalive }),
};
