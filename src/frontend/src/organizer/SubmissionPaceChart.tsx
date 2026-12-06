import { useEffect, useRef, useState } from "react";
import type { LiveBucket } from "./liveApi";

const defaultWidth = 640;
const height = 200;
const left = 36;
const right = 8;
const top = 12;
const bottom = 28;
const gap = 2;
const radius = 4;

function niceStep(max: number): number {
  const rough = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((candidate) => candidate >= rough) ?? 10 * power;
  return Math.max(1, Math.round(step));
}

function roundedTop(x: number, y: number, w: number, h: number): string {
  const r = Math.min(radius, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function bucketLabel(bucket: LiveBucket, minutes: number): string {
  return `Minutes ${bucket.startMinute}–${bucket.startMinute + minutes - 1}`;
}

export function SubmissionPaceChart({ buckets, bucketMinutes }: { buckets: LiveBucket[]; bucketMinutes: number }) {
  const [active, setActive] = useState<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(defaultWidth);

  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry!.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const totals = buckets.map((b) => b.accepted + b.other);
  const step = niceStep(Math.max(...totals, 0));
  const maxY = Math.max(step, Math.ceil(Math.max(...totals, 0) / step) * step);
  const ticks = Array.from({ length: maxY / step + 1 }, (_, i) => i * step);
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const slot = plotWidth / Math.max(buckets.length, 1);
  const barWidth = Math.min(24, slot * 0.6);
  const y = (value: number) => top + plotHeight - (value / maxY) * plotHeight;
  const labelEvery = buckets.length > 12 ? Math.ceil(buckets.length / 12) : 1;
  const hovered = active === null ? null : buckets[active];

  return (
    <figure className="relative">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-sm bg-action" /> Accepted
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-sm bg-chart-rest" /> Other verdicts and waiting
        </span>
      </div>
      <div ref={frame} className="mt-2">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="block max-w-full" role="img" aria-label="Submissions per interval, accepted and other. The same data is in the table below.">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className="stroke-rule" strokeWidth={1} />
            <text x={left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
              {tick}
            </text>
          </g>
        ))}
        {buckets.map((bucket, index) => {
          const x = left + index * slot + (slot - barWidth) / 2;
          const acceptedTop = y(bucket.accepted);
          const acceptedHeight = y(0) - acceptedTop;
          const otherHeight = y(0) - y(bucket.other);
          const otherY = acceptedTop - otherHeight - (bucket.accepted > 0 && bucket.other > 0 ? gap : 0);
          return (
            <g
              key={bucket.startMinute}
              tabIndex={0}
              aria-label={`${bucketLabel(bucket, bucketMinutes)}: ${bucket.accepted} accepted, ${bucket.other} other`}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
              className="group outline-none"
            >
              <rect x={left + index * slot} y={top} width={slot} height={plotHeight} fill="transparent" strokeWidth={2} className="group-focus-visible:stroke-action" />
              {bucket.accepted > 0 &&
                (bucket.other > 0 ? (
                  <rect x={x} y={acceptedTop} width={barWidth} height={acceptedHeight} className="fill-action" />
                ) : (
                  <path d={roundedTop(x, acceptedTop, barWidth, acceptedHeight)} className="fill-action" />
                ))}
              {bucket.other > 0 && <path d={roundedTop(x, otherY, barWidth, otherHeight)} className="fill-chart-rest" />}
              {index % labelEvery === 0 && (
                <text x={left + index * slot + slot / 2} y={height - 10} textAnchor="middle" className="fill-muted text-[11px] tabular-nums">
                  {bucket.startMinute}
                </text>
              )}
            </g>
          );
        })}
        <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} className="stroke-muted" strokeWidth={1} />
      </svg>
      </div>
      <figcaption className="mt-1 text-xs text-muted">Minutes from the start, in {bucketMinutes}-minute intervals.</figcaption>
      {hovered && active !== null && (
        <div
          role="status"
          className="pointer-events-none absolute top-8 z-10 rounded-lg border border-rule bg-surface px-3 py-2 text-xs shadow-lg"
          style={{ left: `${Math.min(80, ((left + active * slot + slot / 2) / width) * 100)}%` }}
        >
          <p className="font-semibold">{bucketLabel(hovered, bucketMinutes)}</p>
          <p className="tabular-nums">{hovered.accepted} accepted</p>
          <p className="tabular-nums">{hovered.other} other verdicts and waiting</p>
        </div>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">Show as table</summary>
        <div className="relative mt-2 overflow-x-auto card">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">Submissions per interval</caption>
            <thead>
              <tr className="table-head border-b border-rule">
                <th scope="col" className="px-4 py-2 font-medium">Interval</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Accepted</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Other</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {buckets.map((bucket) => (
                <tr key={bucket.startMinute}>
                  <th scope="row" className="px-4 py-2 font-normal">{bucketLabel(bucket, bucketMinutes)}</th>
                  <td className="px-4 py-2 text-right">{bucket.accepted}</td>
                  <td className="px-4 py-2 text-right">{bucket.other}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
