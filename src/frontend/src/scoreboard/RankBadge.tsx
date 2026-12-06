const medals: Record<number, string> = {
  1: "bg-amber-400 text-amber-950",
  2: "bg-rule-strong text-ink",
  3: "bg-amber-700 text-white",
};

export function RankBadge({ rank }: { rank: number | null }) {
  if (rank === null) {
    return <span aria-label="Unranked" className="font-semibold text-muted">–</span>;
  }

  const medal = medals[rank];
  return medal ? (
    <span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold ${medal}`}>{rank}</span>
  ) : (
    <span className="font-semibold text-muted">{rank}</span>
  );
}
