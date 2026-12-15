const c = "M10.74 10.53A5.4 5.4 0 1 0 10.74 17.47";
const run = "M1.6 8.6V25.4M1.6 8.6 10.8 14l-9.2 5.4";
const a = "M1 14a5.4 5.4 0 1 0 10.8 0a5.4 5.4 0 1 0 -10.8 0M11.8 8.6v10.8";

const cp: [number, string][] = [
  [0, c],
  [13.8, run],
];

const chapter: [number, string][] = [
  [33.6, c],
  [47.4, "M1.6 2v17.4M1.6 14a5 5.4 0 0 1 10 0v5.4"],
  [61.4, a],
  [76.2, "M1.6 8.6V25.4M1.6 14a5.4 5.4 0 1 0 10.8 0a5.4 5.4 0 1 0 -10.8 0"],
  [90.2, "M4.2 3.4v13.2c0 1.9 1 2.8 2.8 2.8h.8M1 8.6h7.2"],
  [101.2, "M1.2 14h10.6A5.3 5.3 0 1 0 10.25 17.75"],
  [115, "M1.6 8.6v10.8M1.6 14.2c0-3.4 2-5.6 5.2-5.6h.6"],
];

const kyau: [number, string][] = [
  [125.4, "M2 18.2v1.6l-.9 3"],
  [136.6, "M1.6 2v17.4M10 8.6 1.6 15.4M5.4 12.3l4.8 7.1"],
  [149.4, "M1.2 8.6l5 10.6M11 8.6 4.4 25.4"],
  [163, a],
  [177.8, "M1.6 8.6V14a5.1 5.4 0 0 0 10.2 0M11.8 8.6v10.8"],
];

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Glyphs({ glyphs }: { glyphs: [number, string][] }) {
  return glyphs.map(([x, d]) => <path key={x} transform={`translate(${x} 0)`} d={d} />);
}

export function CpMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="-1.4 6 29 22" className={`text-wordmark ${className ?? ""}`} strokeWidth="3.4" {...stroke}>
      <Glyphs glyphs={cp} />
    </svg>
  );
}

export function Wordmark({ className = "h-7 w-auto" }: { className?: string }) {
  return (
    <svg role="img" aria-label="CP CHAPTER, KYAU" viewBox="-0.6 0.2 192 27" className={className} strokeWidth="3.2" {...stroke}>
      <g className="text-wordmark">
        <Glyphs glyphs={cp} />
        <Glyphs glyphs={chapter} />
      </g>
      <g className="text-ink">
        <Glyphs glyphs={kyau} />
      </g>
    </svg>
  );
}
