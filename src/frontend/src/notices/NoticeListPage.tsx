import { Link, useLocation } from "react-router";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { ButtonLink } from "../components/Button";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { PublishedMeta } from "../components/PublishedMeta";
import { PinnedLabel } from "./PinnedLabel";
import { noticesApi } from "./noticesApi";

export function NoticeListPage() {
  const { state, reload } = useApiData(() => noticesApi.list(), []);
  const auth = useAuth().state;
  const isOrganizer = auth.status === "authenticated" && auth.user.roles.includes("Organizer");
  const saved = (useLocation().state as { saved?: string } | null)?.saved;

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notices</h1>
          <p className="mt-1 text-sm text-muted">Official announcements from the club organizers.</p>
        </div>
        {isOrganizer && <ButtonLink to="/organizer/notices/new">New notice</ButtonLink>}
      </div>
      {saved && (
        <div className="mt-6">
          <Alert tone="success">{saved}</Alert>
        </div>
      )}
      {state.status === "loading" && <LoadingState label="Loading notices" />}
      {state.status === "error" && (
        <div className="mt-6">
          <LoadFailure error={state.error} onRetry={reload} />
        </div>
      )}
      {state.status === "ready" && state.data.length === 0 && (
        <p className="mt-6 rounded-md border border-dashed border-rule-strong px-4 py-8 text-center text-muted">No notices yet.</p>
      )}
      {state.status === "ready" && state.data.length > 0 && (
        <ol aria-label="Notices" className="mt-6 divide-y divide-rule card">
          {state.data.map((notice) => (
            <li key={notice.id} className={`px-5 py-4 hover:bg-surface-2 ${notice.isPinned ? "bg-action-soft/50" : ""}`}>
              {notice.isPinned && <PinnedLabel />}
              <h2 className="text-base font-semibold">
                <Link to={`/notices/${notice.id}`} className="hover:text-action">
                  {notice.title}
                </Link>
              </h2>
              <div className="mt-1">
                <PublishedMeta item={notice} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
