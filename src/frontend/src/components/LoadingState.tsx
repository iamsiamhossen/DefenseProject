import { LoaderCircle } from "lucide-react";

export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-16 text-sm text-muted">
      <LoaderCircle aria-hidden="true" className="size-4 text-action motion-safe:animate-spin" />
      {label}
    </div>
  );
}
