import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { useRevealWhen } from "./reveal";

type Tone = "error" | "success" | "notice";

const tones: Record<Tone, string> = {
  error: "border-danger/30 bg-danger/8 [&>svg]:text-danger",
  success: "border-success/30 bg-success/8 [&>svg]:text-success",
  notice: "border-verdict-limit/30 bg-verdict-limit/8 [&>svg]:text-verdict-limit",
};

const icons: Record<Tone, typeof Info> = {
  error: CircleAlert,
  success: CircleCheck,
  notice: Info,
};

export function Alert({ tone, children }: { tone: Tone; children: ReactNode }) {
  const Icon = icons[tone];
  const ref = useRevealWhen<HTMLDivElement>(tone === "error");
  return (
    <div ref={ref} role={tone === "error" ? "alert" : "status"} className={`flex gap-3 rounded-lg border px-4 py-3 text-sm text-ink ${tones[tone]}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
