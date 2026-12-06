import { Pin } from "lucide-react";
import { Link } from "react-router";
import { blogApi, categoryLabel, type BlogPostSummary } from "../blog/blogApi";
import { useApiData } from "../api/useApiData";
import { contestEntryPath } from "../contests/ContestArenaHeader";
import { formatDateTime, formatDuration, modeLabels, toDhakaWallTime } from "../contests/contestFormat";
import type { ContestListItem } from "../contests/contestsApi";
import { PhasePill } from "../contests/PhasePill";
import { noticesApi, type NoticeSummary } from "../notices/noticesApi";

const upcomingLimit = 4;
const latestLimit = 3;
const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function useOptional<T>(load: () => Promise<T>): T | null {
  const { state } = useApiData(load, []);
  return state.status === "ready" ? state.data : null;
}

export function UpcomingContests({ contests, featuredId }: { contests: ContestListItem[] | null; featuredId: string | null }) {
  if (contests === null) {
    return null;
  }

  const upcoming = contests
    .filter((c) => (c.phase === "Published" || c.phase === "Running") && c.id !== featuredId)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, upcomingLimit);

  if (upcoming.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="upcoming-heading" className="mt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="upcoming-heading" className="display text-2xl">
          Also coming up
        </h2>
        <Link to="/contests" className="text-sm font-medium text-action hover:text-action-strong">
          All contests
        </Link>
      </div>
      <ul className="mt-4 divide-y divide-rule border-y border-rule">
        {upcoming.map((contest) => {
          const start = toDhakaWallTime(contest.startsAt);
          const minutes = Math.round((Date.parse(contest.endsAt) - Date.parse(contest.startsAt)) / 60_000);
          return (
            <li key={contest.id}>
              <Link to={contestEntryPath(contest)} className="group grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-4 py-3.5 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
                <span aria-hidden="true" className="text-center leading-none">
                  <span className="display block text-2xl">{start.day}</span>
                  <span className="mt-1 block text-xs font-semibold text-muted">{monthNames[start.month - 1]}</span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold group-hover:text-action">{contest.title}</span>
                  <span className="mt-0.5 block text-sm text-muted tabular-nums">
                    {formatDateTime(contest.startsAt)}, {modeLabels[contest.mode]}, {formatDuration(minutes)}
                  </span>
                </span>
                <span className="col-start-2 sm:col-start-auto">
                  <PhasePill phase={contest.phase} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Latest() {
  const notices = useOptional<NoticeSummary[]>(() => noticesApi.list());
  const posts = useOptional<BlogPostSummary[]>(() => blogApi.list());

  if (notices === null && posts === null) {
    return null;
  }

  return (
    <section aria-label="Latest from the club" className="mt-12 grid gap-x-10 gap-y-10 lg:grid-cols-2">
      {notices !== null && (
        <LatestList
          id="latest-notices"
          title="Latest notices"
          allTo="/notices"
          allLabel="All notices"
          empty="No notices yet."
          items={notices.slice(0, latestLimit).map((notice) => ({ to: `/notices/${notice.id}`, title: notice.title, meta: formatDateTime(notice.publishedAt), pinned: notice.isPinned }))}
        />
      )}
      {posts !== null && (
        <LatestList
          id="latest-posts"
          title="From the blog"
          allTo="/blog"
          allLabel="All posts"
          empty="No posts yet."
          items={posts.slice(0, latestLimit).map((post) => ({ to: `/blog/${post.id}`, title: post.title, meta: `${categoryLabel(post.category)}, ${formatDateTime(post.publishedAt)}` }))}
        />
      )}
    </section>
  );
}

function LatestList({
  id,
  title,
  allTo,
  allLabel,
  empty,
  items,
}: {
  id: string;
  title: string;
  allTo: string;
  allLabel: string;
  empty: string;
  items: { to: string; title: string; meta: string; pinned?: boolean }[];
}) {
  return (
    <div aria-labelledby={`${id}-heading`} role="region">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${id}-heading`} className="display text-2xl">
          {title}
        </h2>
        <Link to={allTo} className="text-sm font-medium text-action hover:text-action-strong">
          {allLabel}
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 border-y border-rule py-5 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {items.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="group block py-3">
                <span className="flex items-start gap-1.5 font-medium group-hover:text-action">
                  {item.pinned && (
                    <>
                      <Pin aria-hidden="true" className="mt-1 size-3.5 shrink-0 text-action" />
                      <span className="sr-only">Pinned: </span>
                    </>
                  )}
                  {item.title}
                </span>
                <span className="mt-0.5 block text-xs text-muted tabular-nums">{item.meta}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
