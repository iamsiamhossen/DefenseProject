const medals: Record<number, string> = {
  1: "gold",
  2: "silver",
  3: "bronze",
};

export function RankBadge({ rank, medal = false }: { rank: number | null; medal?: boolean }) {
  if (rank === null) {
    return <span aria-label="Unranked" className="font-semibold text-muted">–</span>;
  }

  const award = medal ? medals[rank] : undefined;
  return (
    <span className="font-semibold tabular-nums">
      {rank}
      {award && <span className="sr-only">, {award} medal</span>}
    </span>
  );
}
