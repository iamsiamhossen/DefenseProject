import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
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
          <div className="relative">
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

interface CalendarPopoverProps {
  label: string;
  value: WallTime | null;
  clearable: boolean;
  onSelect: (wall: WallTime) => void;
  onClear: () => void;
  onDone: () => void;
}

function CalendarPopover({ label, value, clearable, onSelect, onClear, onDone }: CalendarPopoverProps) {
  const today = toDhakaWallTime(new Date().toISOString());
  const [focused, setFocused] = useState<Day>(value ?? today);
  const [time, setTime] = useState({ hour: value?.hour ?? 9, minute: value?.minute ?? 0 });
  const [placement, setPlacement] = useState({ above: false, alignRight: false });
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(true);
  const titleId = useId();

  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const anchor = popover?.parentElement;
    if (!popover || !anchor) {
      return;
    }

    const box = popover.getBoundingClientRect();
    const field = anchor.getBoundingClientRect();
    const headerHeight = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    const above = box.bottom > window.innerHeight && field.top - box.height - 8 > headerHeight;
    const alignRight = box.right > document.documentElement.clientWidth - 8;
    setPlacement({ above, alignRight });
    if (!above && box.bottom > window.innerHeight) {
      popover.scrollIntoView({ block: "nearest" });
    }
  }, []);

  useEffect(() => {
    if (moveFocus.current) {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focused)}"]`)?.focus();
      moveFocus.current = false;
    }
  }, [focused]);

  const selected: Day | null = value;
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
    if (selected) {
      pick(selected, next);
    }
  }

  const clock = to12Hour(time.hour);
  const isCurrentMonth = focused.year === today.year && focused.month === today.month;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${label}: choose date and time`}
      className={`absolute z-30 w-[20.5rem] max-w-[calc(100vw-2rem)] card p-4 shadow-xl shadow-ink/10 ${
        placement.above ? "bottom-full mb-2" : "top-full mt-2"
      } ${placement.alignRight ? "right-0" : "left-0"}`}
    >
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
      <table ref={gridRef} role="grid" aria-labelledby={titleId} className="mt-3 w-full table-fixed border-collapse text-center">
        <thead>
          <tr>
            {weekdays.map(([short, long]) => (
              <th key={long} scope="col" abbr={long} className="pb-2 text-[11px] font-semibold text-muted">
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
                  <td key={day.day} role="gridcell" aria-selected={sameDay(day, selected)} className="p-[3px]">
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
                      className={`inline-flex aspect-square w-full items-center justify-center rounded-lg text-sm tabular-nums transition-colors ${
                        sameDay(day, selected)
                          ? "bg-action font-semibold text-on-action shadow-sm"
                          : `hover:bg-surface-3 ${sameDay(day, today) ? "font-semibold text-action ring-1 ring-action/60 ring-inset" : "text-ink"}`
                      }`}
                    >
                      {day.day}
                    </button>
                  </td>
                ) : (
                  <td key={`blank-${column}`} className="p-[3px]">
                    <span className="block aspect-square w-full" />
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 border-t border-rule pt-3">
        <fieldset>
          <legend className="text-xs font-semibold text-muted">Time</legend>
          <div className="mt-2 flex items-center gap-1.5">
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
        <div role="group" aria-label="Common times" className="mt-3 grid grid-cols-4 gap-1.5">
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
      <div className="mt-4 flex items-center justify-end gap-1">
        {clearable && (
          <button type="button" onClick={onClear} className="min-h-9 rounded-md px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink">
            Clear
          </button>
        )}
        <button type="button" onClick={onDone} className="min-h-9 rounded-md bg-action px-4 text-sm font-semibold text-on-action hover:bg-action-strong">
          Done
        </button>
      </div>
    </div>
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
