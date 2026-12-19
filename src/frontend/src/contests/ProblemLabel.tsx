export function ProblemLabel({ label, title }: { label: string; title?: string }) {
  return (
    <span title={title} className="inline-block min-w-5 shrink-0 text-sm font-bold text-ink">
      {label}
    </span>
  );
}
