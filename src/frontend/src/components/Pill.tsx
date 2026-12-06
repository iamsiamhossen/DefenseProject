import type { ReactNode } from "react";

export type PillTone = "neutral" | "action" | "success" | "danger" | "limit" | "accent";

const tones: Record<PillTone, string> = {
  neutral: "text-muted",
  action: "text-action",
  success: "text-success",
  danger: "text-danger",
  limit: "text-verdict-limit",
  accent: "text-accent",
};

export function Pill({ tone = "neutral", live = false, children }: { tone?: PillTone; live?: boolean; children: ReactNode }) {
  return (
    <span className={`pill inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tones[tone]}`}>
      {live && <span aria-hidden="true" className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" />}
      {children}
    </span>
  );
}
