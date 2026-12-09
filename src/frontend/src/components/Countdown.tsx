type CountdownSize = "sm" | "md" | "lg";

const sizes: Record<CountdownSize, { wrapper: string; digits: string; day: string; colon: string; label: string }> = {
  sm: { wrapper: "inline-flex items-baseline gap-x-2", digits: "text-base", day: "mr-1 text-xs text-muted", colon: "px-px", label: "text-sm text-muted" },
  md: { wrapper: "flex flex-col gap-1", digits: "text-3xl", day: "mr-1.5 text-base font-semibold text-muted", colon: "px-0.5", label: "text-xs text-muted" },
  lg: { wrapper: "flex flex-wrap items-end gap-x-5 gap-y-2", digits: "text-5xl sm:text-6xl", day: "mr-2 text-xl font-semibold text-muted", colon: "px-1", label: "pb-2 text-sm font-semibold text-muted" },
};

function countdownParts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86_400),
    units: [
      { value: Math.floor((total % 86_400) / 3600), unit: "hour" },
      { value: Math.floor((total % 3600) / 60), unit: "minute" },
      { value: total % 60, unit: "second" },
    ],
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

export function formatCountdown(ms: number): string {
  const { days, units } = countdownParts(ms);
  const clock = units.map((u) => pad(u.value)).join(":");
  return days > 0 ? `${days}d ${clock}` : clock;
}

export function spokenCountdown(ms: number): string {
  const { days, units } = countdownParts(ms);
  return [{ value: days, unit: "day" }, ...units]
    .filter((u, index) => index > 0 || u.value > 0)
    .map((u) => `${u.value} ${u.unit}${u.value === 1 ? "" : "s"}`)
    .join(", ");
}

export function Countdown({ ms, label, size = "md", live = false }: { ms: number; label?: string; size?: CountdownSize; live?: boolean }) {
  const { days, units } = countdownParts(ms);
  const style = sizes[size];

  return (
    <span role="timer" aria-label={label ? `${label} ${spokenCountdown(ms)}` : spokenCountdown(ms)} className={style.wrapper}>
      {label && <span className={style.label}>{label}</span>}
      <span aria-hidden="true" className={`display flex items-baseline leading-none ${style.digits}`}>
        {days > 0 && (
          <>
            <span>{days}</span>
            <span className={style.day}>d</span>
          </>
        )}
        {units.map((u, index) => (
          <span key={u.unit} className="flex items-baseline">
            {index > 0 && <span className={`${style.colon} font-light text-muted/80`}>:</span>}
            <span className={live && u.unit === "second" ? "text-success" : undefined}>{pad(u.value)}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
