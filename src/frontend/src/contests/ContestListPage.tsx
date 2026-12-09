import { contestEntryPath } from "./ContestArenaHeader";
import { useRef, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router";
import { useApiData } from "../api/useApiData";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { ContestTable } from "./ContestTable";
import { contestsApi, type ContestListItem } from "./contestsApi";

type TabId = "running" | "upcoming" | "past";

const tabs: { id: TabId; label: string; includes: (contest: ContestListItem) => boolean; empty: string }[] = [
  { id: "running", label: "Running", includes: (contest) => contest.phase === "Running", empty: "No contest is running right now." },
  { id: "upcoming", label: "Upcoming", includes: (contest) => contest.phase === "Published", empty: "No upcoming contests yet." },
  { id: "past", label: "Past", includes: (contest) => contest.phase === "Ended" || contest.phase === "Finalized", empty: "No past contests yet." },
];

function countSummary(contests: ContestListItem[]): string {
  const running = contests.filter(tabs[0]!.includes).length;
  const upcoming = contests.filter(tabs[1]!.includes).length;
  const parts = [running > 0 ? `${running} running now` : null, upcoming > 0 ? `${upcoming} upcoming` : null].filter(Boolean);
  const total = `${contests.length} ${contests.length === 1 ? "contest" : "contests"}`;
  return parts.length > 0 ? `${total}, ${parts.join(" and ")}` : total;
}

export function ContestListPage() {
  const { state, reload } = useApiData(() => contestsApi.list(), []);

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Contests</h1>
      {state.status === "ready" && state.data.length > 0 && (
        <p className="mt-1 text-sm text-muted tabular-nums">{countSummary(state.data)}</p>
      )}
      <div className="mt-6">
        {state.status === "loading" && <LoadingState label="Loading contests" />}
        {state.status === "error" && <LoadFailure error={state.error} onRetry={reload} />}
        {state.status === "ready" && <ContestBrowser contests={state.data} />}
      </div>
    </section>
  );
}

function ContestBrowser({ contests }: { contests: ContestListItem[] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  if (contests.length === 0) {
    return <p className="text-muted">No contests have been published yet. Published contests will appear here.</p>;
  }

  const requested = tabs.find((tab) => tab.id === searchParams.get("tab"));
  const active = requested ?? tabs.find((tab) => contests.some(tab.includes)) ?? tabs[0]!;
  const query = searchParams.get("q") ?? "";
  const needle = query.trim().toLocaleLowerCase();
  const matching = contests.filter(active.includes).filter((contest) => contest.title.toLocaleLowerCase().includes(needle));

  function update(next: { tab?: TabId; q?: string }) {
    const params = new URLSearchParams(searchParams);
    if (next.tab) {
      params.set("tab", next.tab);
    }

    if (next.q !== undefined) {
      if (next.q) {
        params.set("q", next.q);
      } else {
        params.delete("q");
      }
    }

    setSearchParams(params, { replace: next.q !== undefined });
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = tabs.findIndex((tab) => tab.id === active.id);
    const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const target = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : offset ? tabs[(index + offset + tabs.length) % tabs.length] : undefined;
    if (target) {
      event.preventDefault();
      update({ tab: target.id });
      tabRefs.current[target.id]?.focus();
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div role="tablist" aria-label="Contests by status" className="inline-flex gap-1 card p-1">
          {tabs.map((tab) => {
            const selected = tab.id === active.id;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[tab.id] = element;
                }}
                type="button"
                role="tab"
                id={`contests-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls="contests-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => update({ tab: tab.id })}
                onKeyDown={onTabKeyDown}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium ${selected ? "bg-action text-on-action shadow-sm" : "text-muted hover:bg-ground hover:text-ink"}`}
              >
                {tab.label}{" "}
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${selected ? "bg-action-strong" : "bg-ground"}`}>
                  <span className="sr-only">(</span>
                  {contests.filter(tab.includes).length}
                  <span className="sr-only">)</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full max-w-xs">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="contest-search"
            type="search"
            aria-label="Search contests"
            placeholder="Search contests"
            className="block w-full control py-1.75 pr-3 pl-9 text-sm placeholder:text-muted"
            value={query}
            onChange={(event) => update({ q: event.target.value })}
          />
        </div>
      </div>
      <div id="contests-panel" role="tabpanel" aria-labelledby={`contests-tab-${active.id}`} className="mt-4">
        {matching.length > 0 ? (
          <ContestTable
            caption={`${active.label} contests`}
            contests={matching}
            linkTo={contestEntryPath}
            showPhase
            showScoreboard
          />
        ) : (
          <p className="rounded-lg border border-dashed border-rule-strong px-4 py-10 text-center text-muted">{needle ? `No ${active.label.toLowerCase()} contests match “${query.trim()}”.` : active.empty}</p>
        )}
      </div>
    </>
  );
}
