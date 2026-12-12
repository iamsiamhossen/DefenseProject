import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { controlClasses, Field } from "../components/Field";
import { daysInMonth, formatDhakaDateTime, formatWallTime, from12Hour, fromDhakaInput, parseWallTime, to12Hour, toDhakaWallTime, type WallTime } from "./contestFormat";

export const dateTimeFormatError = "Enter the date and time as YYYY-MM-DD hh:mm AM or PM, for example 2030-01-06 09:00 AM.";

interface DateTimeFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  errors?: string[];
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  shortcuts?: ReactNode;
}

export function DateTimeField({ label, hint, value, onChange, errors = [], required, disabled, clearable = false, shortcuts }: DateTimeFieldProps) {
  const [open, setOpen] = useState(false);
  const [showFormatError, setShowFormatError] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const previewId = useId();
  const hintId = useId();
  const parsed = parseWallTime(value);
  const formatInvalid = showFormatError && value.trim() !== "" && !parsed;
  const allErrors = formatInvalid ? [dateTimeFormatError, ...errors.filter((error) => error !== dateTimeFormatError)] : errors;
  const iso = fromDhakaInput(value);

  useEffect(() => {
    if (!open) {
      return;
    }

    const closeOnOutside = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }

  function normalize() {
    if (parsed) {
      const canonical = formatWallTime(parsed);
      if (canonical !== value) {
        onChange(canonical);
      }
    }
    setShowFormatError(value.trim() !== "" && !parsed);
  }

  return (
    <Field label={label} errors={allErrors}>
      {(control) => (
        <div
          ref={wrapperRef}
          className="relative"
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) {
              event.preventDefault();
              close(true);
            }
          }}
          onBlur={(event) => {
            if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) {
              setOpen(false);
            }
          }}
        >
          <div ref={fieldRef} className="relative">
            <input
              {...control}
              aria-describedby={[control["aria-describedby"], iso ? previewId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined}
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="YYYY-MM-DD hh:mm AM"
              required={required}
              disabled={disabled}
              value={value}
              onChange={(event) => {
                onChange(event.target.value);
                if (showFormatError && parseWallTime(event.target.value)) {
                  setShowFormatError(false);
                }
              }}
              onBlur={normalize}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && event.altKey) {
                  event.preventDefault();
                  setOpen(true);
                }
              }}
              className={`${controlClasses(allErrors.length > 0)} pr-11 tabular-nums placeholder:text-muted/70`}
            />
            <button
              ref={triggerRef}
              type="button"
              disabled={disabled}
              aria-label={`Choose ${label.toLowerCase()} date and time`}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => setOpen((current) => !current)}
              className="absolute right-1 bottom-1 inline-flex size-8 items-center justify-center rounded text-muted hover:bg-ground hover:text-ink disabled:cursor-not-allowed disabled:hover:bg-transparent"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M3 10h18M8 3v4M16 3v4" />
              </svg>
            </button>
          </div>
          {iso && (
            <p id={previewId} className="mt-1 text-sm text-muted tabular-nums">
              {formatDhakaDateTime(iso)}
            </p>
          )}
          {hint && (
            <p id={hintId} className="mt-1 text-sm text-muted">
              {hint}
            </p>
          )}
          {shortcuts && !disabled && <div className="mt-2 flex flex-wrap gap-1.5">{shortcuts}</div>}
          {open && (
            <CalendarPopover
              anchor={fieldRef}
              label={label}
              value={parsed}
              clearable={clearable && value !== ""}
              onSelect={(wall) => {
                onChange(formatWallTime(wall));
                setShowFormatError(false);
              }}
              onClear={() => {
                onChange("");
                close(true);
              }}
              onDone={() => close(true)}
            />
          )}
        </div>
      )}
    </Field>
  );
}

interface Day {
  year: number;
  month: number;
  day: number;
}

const weekdays = [
  ["Su", "Sunday"],
  ["Mo", "Monday"],
  ["Tu", "Tuesday"],
  ["We", "Wednesday"],
  ["Th", "Thursday"],
  ["Fr", "Friday"],
  ["Sa", "Saturday"],
] as const;

const monthTitle = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const dayName = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const utc = ({ year, month, day }: Day) => Date.UTC(year, month - 1, day);
const sameDay = (a: Day | null, b: Day | null) => Boolean(a && b && a.year === b.year && a.month === b.month && a.day === b.day);
const dayKey = ({ year, month, day }: Day) => `${year}-${month}-${day}`;

function addDays(day: Day, count: number): Day {
  const date = new Date(utc(day) + count * 86_400_000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function addMonths({ year, month, day }: Day, count: number): Day {
  const index = year * 12 + (month - 1) + count;
  const target = { year: Math.floor(index / 12), month: (index % 12) + 1 };
  return { ...target, day: Math.min(day, daysInMonth(target.year, target.month)) };
}

interface Rect {
  top: number;
  bottom: number;
  left: number;
}

export interface PopoverPlacement {
  top: number;
  left: number;
  maxHeight: number;
}

const edge = 8;
const gap = 6;

export function placePopover(anchor: Rect, size: { width: number; height: number }, viewport: { width: number; height: number }, topInset: number): PopoverPlacement {
  const ceiling = Math.max(edge, topInset + edge);
  const floor = viewport.height - edge;
  const below = floor - (anchor.bottom + gap);
  const above = anchor.top - gap - ceiling;
  const left = Math.max(edge, Math.min(anchor.left, viewport.width - edge - size.width));

  if (size.height <= below) {
    return { top: anchor.bottom + gap, left, maxHeight: below };
  }

  if (size.height <= above) {
    return { top: anchor.top - gap - size.height, left, maxHeight: above };
  }

  const preferred = below >= above ? anchor.bottom + gap : anchor.top - gap - size.height;
  const top = Math.max(ceiling, Math.min(preferred, floor - size.height));
  return { top, left, maxHeight: Math.max(floor - top, 0) };
}

const sheetQuery = "(max-width: 639px)";

function useSheetLayout(): boolean {
  const [sheet, setSheet] = useState(() => window.matchMedia?.(sheetQuery).matches ?? false);

  useEffect(() => {
    const media = window.matchMedia?.(sheetQuery);
    if (!media) {
      return;
    }

    const update = () => setSheet(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return sheet;
}

interface CalendarPopoverProps {
  anchor: RefObject<HTMLElement | null>;
  label: string;
  value: WallTime | null;
  clearable: boolean;
  onSelect: (wall: WallTime) => void;
  onClear: () => void;
  onDone: () => void;
}

function CalendarPopover({ anchor, label, value, clearable, onSelect, onClear, onDone }: CalendarPopoverProps) {
  const [{ today, suggested }] = useState(() => {
    const now = Date.now();
    return {
      today: toDhakaWallTime(new Date(now).toISOString()),
      suggested: toDhakaWallTime(new Date(Math.ceil(now / fiveMinutes) * fiveMinutes).toISOString()),
    };
  });
  const initial = value ?? suggested;
  const [focused, setFocused] = useState<Day>(initial);
  const [time, setTime] = useState({ hour: initial.hour, minute: initial.minute });
  const sheet = useSheetLayout();
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(true);
  const titleId = useId();

  useLayoutEffect(() => {
    if (sheet) {
      setPlacement(null);
      return;
    }

    let frame = 0;
    const place = () => {
      const popover = popoverRef.current;
      const field = anchor.current;
      if (!popover || !field) {
        return;
      }

      const header = document.querySelector("header[data-site-chrome]")?.getBoundingClientRect().bottom ?? 0;
      setPlacement(
        placePopover(
          field.getBoundingClientRect(),
          { width: popover.offsetWidth, height: popover.scrollHeight + popover.offsetHeight - popover.clientHeight },
          { width: document.documentElement.clientWidth, height: window.innerHeight },
          Math.max(0, header),
        ),
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };

    place();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [sheet, anchor]);

  useEffect(() => {
    if (moveFocus.current) {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focused)}"]`)?.focus();
      moveFocus.current = false;
    }
  }, [focused]);

  const selected: Day = value ?? suggested;
  const offset = new Date(Date.UTC(focused.year, focused.month - 1, 1)).getUTCDay();
  const total = daysInMonth(focused.year, focused.month);
  const cells: (Day | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: total }, (_, index) => ({ year: focused.year, month: focused.month, day: index + 1 })),
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));

  function go(day: Day, focus: boolean) {
    moveFocus.current = focus;
    setFocused(day);
  }

  function pick(day: Day, nextTime = time) {
    onSelect({ ...day, ...nextTime });
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, day: Day) {
    const weekday = new Date(utc(day)).getUTCDay();
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => addDays(day, -weekday),
      End: () => addDays(day, 6 - weekday),
      PageUp: () => addMonths(day, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(day, event.shiftKey ? 12 : 1),
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      go(move(), true);
    }
  }

  function changeTime(next: { hour: number; minute: number }) {
    setTime(next);
    pick(selected, next);
  }

  const clock = to12Hour(time.hour);
  const isCurrentMonth = focused.year === today.year && focused.month === today.month;

  return (
    <>
      {sheet && <div aria-hidden="true" data-testid="picker-backdrop" onPointerDown={onDone} className="fixed inset-0 z-[60] bg-ink/40" />}
      <div
        ref={popoverRef}
        role="dialog"
        aria-label={`${label}: choose date and time`}
        style={sheet ? undefined : { top: placement?.top ?? 0, left: placement?.left ?? 0, maxHeight: placement?.maxHeight, visibility: placement ? undefined : "hidden" }}
        className={
          sheet
            ? "fixed inset-x-0 bottom-0 z-[60] max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-rule bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl shadow-ink/20"
            : "fixed z-40 w-[19rem] overflow-y-auto card p-3 shadow-xl shadow-ink/10"
        }
      >
      {sheet && <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-10 rounded-full bg-rule-strong" />}
      <div className="flex items-center gap-1">
        <p id={titleId} aria-live="polite" className="mr-auto pl-1 text-base font-semibold tracking-tight">
          {monthTitle.format(utc({ ...focused, day: 1 }))}
        </p>
        <button
          type="button"
          disabled={isCurrentMonth && sameDay(focused, today)}
          onClick={() => go({ year: today.year, month: today.month, day: today.day }, false)}
          className="mr-1 rounded-md px-2 py-1 text-xs font-semibold text-action hover:bg-action-soft disabled:cursor-default disabled:text-muted disabled:hover:bg-transparent"
        >
          Today
        </button>
        <MonthButton label="Previous month" direction="previous" onClick={() => go(addMonths(focused, -1), false)} />
        <MonthButton label="Next month" direction="next" onClick={() => go(addMonths(focused, 1), false)} />
      </div>
      <table ref={gridRef} role="grid" aria-labelledby={titleId} className="mt-2 w-full table-fixed border-collapse text-center">
        <thead>
          <tr>
            {weekdays.map(([short, long]) => (
              <th key={long} scope="col" abbr={long} className="pb-1 text-[11px] font-semibold text-muted">
                {short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((day, column) =>
                day ? (
                  <td key={day.day} role="gridcell" aria-selected={sameDay(day, selected)} className="p-px">
                    <button
                      type="button"
                      data-day={dayKey(day)}
                      tabIndex={sameDay(day, focused) ? 0 : -1}
                      aria-label={dayName.format(utc(day))}
                      aria-current={sameDay(day, today) ? "date" : undefined}
                      onClick={() => {
                        go(day, false);
                        pick(day);
                      }}
                      onKeyDown={(event) => handleDayKey(event, day)}
                      className={`inline-flex h-10 w-full items-center justify-center rounded-lg sm:h-8 text-sm tabular-nums transition-colors ${
                        sameDay(day, selected)
                          ? "bg-action font-semibold text-on-action shadow-sm"
                          : `hover:bg-surface-3 ${sameDay(day, today) ? "font-semibold text-action ring-1 ring-action/60 ring-inset" : "text-ink"}`
                      }`}
                    >
                      {day.day}
                    </button>
                  </td>
                ) : (
                  <td key={`blank-${column}`} className="p-px">
                    <span className="block h-10 w-full sm:h-8" />
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 border-t border-rule pt-2">
        <fieldset>
          <legend className="text-xs font-semibold text-muted">Time</legend>
          <div className="mt-1.5 flex items-center gap-1.5">
            <TimeSpin label="Hour" value={clock.hour} min={1} max={12} step={1} onChange={(hour) => changeTime({ ...time, hour: from12Hour(hour, clock.period) })} />
            <span aria-hidden="true" className="font-semibold text-muted">
              :
            </span>
            <TimeSpin label="Minute" value={time.minute} min={0} max={59} step={5} onChange={(minute) => changeTime({ ...time, minute })} />
            <div role="group" aria-label="AM or PM" className="ml-1 inline-flex rounded-lg border border-rule-strong p-0.5">
              {(["AM", "PM"] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  aria-pressed={clock.period === period}
                  onClick={() => changeTime({ ...time, hour: from12Hour(clock.hour, period) })}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${clock.period === period ? "bg-action text-on-action" : "text-muted hover:text-ink"}`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>
        </fieldset>
        <div role="group" aria-label="Common times" className="mt-2 grid grid-cols-4 gap-1.5">
          {commonTimes.map((common) => {
            const active = time.hour === common.hour && time.minute === common.minute;
            const shown = to12Hour(common.hour);
            return (
              <button
                key={common.hour}
                type="button"
                aria-pressed={active}
                onClick={() => changeTime(common)}
                className={`rounded-md border px-1 py-1 text-xs font-medium whitespace-nowrap tabular-nums ${
                  active ? "border-action bg-action-soft text-action" : "border-rule text-ink-soft hover:bg-surface-2"
                }`}
              >
                {shown.hour}:{two(common.minute)} {shown.period}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1">
        {clearable && (
          <button type="button" onClick={onClear} className="min-h-9 rounded-md px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink">
            Clear
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (!value) {
              pick(selected);
            }
            onDone();
          }}
          className="min-h-9 rounded-md bg-action px-4 text-sm font-semibold text-on-action hover:bg-action-strong">
          Done
        </button>
      </div>
      </div>
    </>
  );
}

function MonthButton({ label, direction, onClick }: { label: string; direction: "previous" | "next"; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-ground hover:text-ink">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={direction === "previous" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
      </svg>
    </button>
  );
}

const fiveMinutes = 5 * 60_000;

const commonTimes = [
  { hour: 9, minute: 0 },
  { hour: 14, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 21, minute: 0 },
];

const two = (value: number) => String(value).padStart(2, "0");

function TimeSpin({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(two(value));

  useEffect(() => setText(two(value)), [value]);

  function commit(raw: string) {
    const number = Number.parseInt(raw, 10);
    if (Number.isNaN(number) || number < min || number > max) {
      setText(two(value));
      return;
    }

    setText(two(number));
    onChange(number);
  }

  return (
    <input
      type="text"
      role="spinbutton"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={two(value)}
      inputMode="numeric"
      maxLength={2}
      value={text}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "").slice(0, 2);
        setText(digits);
        if (digits.length === 2) {
          commit(digits);
        }
      }}
      onBlur={() => commit(text)}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const delta = event.key === "ArrowUp" ? step : -step;
          const span = max - min + 1;
          onChange(((((value - min + delta) % span) + span) % span) + min);
        } else if (event.key === "Enter") {
          event.preventDefault();
          commit(text);
        }
      }}
      className="w-12 rounded-lg border border-rule-strong bg-surface px-1 py-1.5 text-center text-sm font-medium tabular-nums text-ink focus:border-action"
    />
  );
}
