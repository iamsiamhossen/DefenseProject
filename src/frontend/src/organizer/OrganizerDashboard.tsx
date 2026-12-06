import { Megaphone, PenLine, Plus } from "lucide-react";
import { Link } from "react-router";
import { useApiData, type ApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { formatDateTime } from "../contests/contestFormat";
import { organizerContestsApi, type ContestListItem, type ContestPhase } from "../contests/contestsApi";
import { practiceLibraryId } from "../practice/practiceApi";
import { LiveWatch } from "./LiveWatch";
import { OrganizerStrip } from "./OrganizerStrip";

interface ContestGroup {
  phase: ContestPhase;
  registrations: boolean;
  title: string;
  action: string;
  link: (contest: ContestListItem) => string;
  detail: (contest: ContestListItem) => string;
}

const groups: ContestGroup[] = [
  {
    phase: "Ended",
    registrations: true,
    title: "Waiting for final standings",
    action: "Review and finalize",
    link: (c) => `/organizer/contests/${c.id}`,
    detail: (c) => `Ended ${formatDateTime(c.endsAt)}, ${participants(c)}`,
  },
  {
    phase: "Published",
    registrations: true,
    title: "Upcoming",
    action: "Manage",
    link: (c) => `/organizer/contests/${c.id}`,
    detail: (c) => `Starts ${formatDateTime(c.startsAt)}, ${participants(c)}`,
  },
  {
    phase: "Draft",
    registrations: false,
    title: "Drafts",
    action: "Continue",
    link: (c) => `/organizer/contests/${c.id}`,
    detail: (c) => (c.problemCount === 0 ? "No problems yet" : c.problemCount === 1 ? "1 problem, not published" : `${c.problemCount} problems, not published`),
  },
];

function participants(contest: ContestListItem): string {
  return contest.participantCount === 1 ? "1 registered" : `${contest.participantCount} registered`;
}

export function OrganizerDashboard() {
  const auth = useAuth().state;
  const name = auth.status === "authenticated" ? auth.user.fullName : null;
  const { state, reload } = useApiData(() => organizerContestsApi.list(), []);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-3xl">Organizer dashboard</h1>
          {name && (
            <p className="mt-1 text-sm text-muted">
              Welcome back, <span className="font-medium text-ink">{name}</span>.
            </p>
          )}
        </div>
        <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
          <ButtonLink to="/organizer/contests/new">
            <Plus aria-hidden="true" />
            New contest
          </ButtonLink>
          <ButtonLink to={`/organizer/contests/${practiceLibraryId}/problems/new/internal`} variant="secondary">
            <Plus aria-hidden="true" />
            Practice problem
          </ButtonLink>
          <ButtonLink to="/organizer/notices/new" variant="secondary">
            <Megaphone aria-hidden="true" />
            Publish notice
          </ButtonLink>
          <ButtonLink to="/organizer/blog/new" variant="secondary">
            <PenLine aria-hidden="true" />
            Write blog post
          </ButtonLink>
        </nav>
      </div>

      <OrganizerStrip />
      {state.status === "ready" && <LiveWatch contests={state.data.filter((c) => c.phase === "Running")} />}
      <ContestsPanel state={state} reload={reload} />

      <p className="text-right text-sm">
        <Link to="/?preview=student" className="font-medium text-action hover:text-action-strong">
          Preview the public homepage
        </Link>
      </p>
    </section>
  );
}

function ContestsPanel({ state, reload }: { state: ApiData<ContestListItem[]>; reload: () => void }) {
  return (
    <section aria-labelledby="dashboard-contests-heading" className="card px-4 py-3">
      <h2 id="dashboard-contests-heading" className="text-sm font-semibold">
        Contests
      </h2>
      {state.status === "loading" && <LoadingState label="Loading contests" />}
      {state.status === "error" && (
        <div className="mt-2">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && <ContestGroups contests={state.data} />}
    </section>
  );
}

function ContestGroups({ contests }: { contests: ContestListItem[] }) {
  const shown = groups
    .map((group) => ({ group, items: contests.filter((c) => c.phase === group.phase) }))
    .filter(({ items }) => items.length > 0);
  const running = contests.some((c) => c.phase === "Running");

  if (shown.length === 0) {
    return (
      <p className="mt-2 text-sm text-muted">
        {running ? "Running contests are under Live now. No upcoming, unfinished or draft contests." : "No running, upcoming, unfinished or draft contests. Create one with New contest."}
      </p>
    );
  }

  return (
    <div className="mt-2 divide-y divide-rule">
      {shown.map(({ group, items }) => (
        <section key={group.phase} aria-labelledby={`dashboard-${group.phase}`} className="py-3 first:pt-1 last:pb-1">
          <h3 id={`dashboard-${group.phase}`} className="text-xs font-semibold text-muted">
            {group.title} <span className="tabular-nums">({items.length})</span>
          </h3>
          <ul className="mt-1.5 space-y-1">
            {items.map((contest) => (
              <li key={contest.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{contest.title}</span>
                  <span className="block text-xs text-muted tabular-nums">{group.detail(contest)}</span>
                </span>
                <span className="flex items-center gap-4">
                  {group.registrations && (
                    <Link
                      to={`/organizer/contests/${contest.id}#participants`}
                      aria-label={`Registrations for ${contest.title}: ${contest.participantCount}`}
                      className="text-sm whitespace-nowrap text-muted hover:text-action"
                    >
                      Registrations ({contest.participantCount})
                    </Link>
                  )}
                  <Link
                    to={group.link(contest)}
                    aria-label={`${group.action}: ${contest.title}`}
                    className="text-sm font-medium whitespace-nowrap text-action hover:text-action-strong"
                  >
                    {group.action}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
