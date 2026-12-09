import { Link, useSearchParams } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { LoadingState } from "../components/LoadingState";
import { useNow } from "../contests/ContestClock";
import { contestsApi, type ContestListItem } from "../contests/contestsApi";
import { leaderboardApi, type Leaderboard } from "../leaderboard/LeaderboardPage";
import { OrganizerDashboard } from "../organizer/OrganizerDashboard";
import { featuredContest, HomeHero } from "./HomeHero";
import { LatestNotices, LatestPosts, UpcomingContests, useOptional } from "./HomeSections";
import { StandingsExplainer } from "./StandingsExplainer";

export function HomePage() {
  const { state } = useAuth();
  const [params] = useSearchParams();
  const organizer = state.status === "authenticated" && state.user.roles.includes("Organizer");
  const preview = params.get("preview") === "student";

  if (state.status === "loading") {
    return <LoadingState label="Checking your session" />;
  }

  if (organizer && !preview) {
    return <OrganizerDashboard />;
  }

  return (
    <>
      {organizer && (
        <p role="status" className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-action/30 bg-action-soft px-4 py-2 text-sm">
          You're previewing the public homepage.
          <Link to="/" className="font-medium text-action hover:text-action-strong">
            Back to your dashboard
          </Link>
        </p>
      )}
      <PublicHome />
    </>
  );
}

function PublicHome() {
  const contests = useOptional<ContestListItem[]>(() => contestsApi.list());
  const board = useOptional<Leaderboard>(() => leaderboardApi.get());
  const now = useNow(60_000);
  const featured = contests === null ? null : featuredContest(contests, now);

  return (
    <>
      <HomeHero contests={contests} board={board} />
      <UpcomingContests contests={contests} featuredId={featured?.id ?? null} />
      <div className="mt-12 grid gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <LatestNotices />
        <LatestPosts />
      </div>
      <StandingsExplainer />
    </>
  );
}
