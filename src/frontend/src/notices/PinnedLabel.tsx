import { Pin } from "lucide-react";

export function PinnedLabel() {
  return (
    <span className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-action">
      <Pin aria-hidden="true" className="size-3.5" />
      Pinned
    </span>
  );
}
