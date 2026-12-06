import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/client";
import { useApiData } from "../api/useApiData";
import { useAuth } from "../auth/AuthContext";
import { Alert } from "../components/Alert";
import { Button, ButtonLink } from "../components/Button";
import { ConfirmAction } from "../components/ConfirmAction";
import { LoadFailure } from "../components/LoadFailure";
import { LoadingState } from "../components/LoadingState";
import { PublishedMeta } from "../components/PublishedMeta";
import { Statement } from "../statements/Statement";
import { PinnedLabel } from "./PinnedLabel";
import { noticesApi, type Notice } from "./noticesApi";

export function NoticePage() {
  const { noticeId = "" } = useParams();
  const { state, reload, replace } = useApiData(() => noticesApi.get(noticeId), [noticeId]);
  const auth = useAuth().state;
  const isOrganizer = auth.status === "authenticated" && auth.user.roles.includes("Organizer");
  const saved = (useLocation().state as { saved?: string } | null)?.saved;

  return (
    <section className="max-w-3xl">
      <Link to="/notices" className="text-sm text-muted hover:text-action">
        Notices
      </Link>
      {state.status === "loading" && <LoadingState label="Loading notice" />}
      {state.status === "error" && (
        <div className="mt-4">
          <LoadFailure error={state.error} onRetry={reload} notFoundTitle="Notice not found" />
        </div>
      )}
      {state.status === "ready" && (
        <>
          {state.data.isPinned && (
            <div className="mt-3">
              <PinnedLabel />
            </div>
          )}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{state.data.title}</h1>
          <div className="mt-1">
            <PublishedMeta item={state.data} />
          </div>
          {saved && (
            <div className="mt-4">
              <Alert tone="success">{saved}</Alert>
            </div>
          )}
          <Statement text={state.data.body} />
          {isOrganizer && <OrganizerActions noticeId={state.data.id} pinned={state.data.isPinned} onPinned={replace} />}
        </>
      )}
    </section>
  );
}

function OrganizerActions({ noticeId, pinned, onPinned }: { noticeId: string; pinned: boolean; onPinned: (notice: Notice) => void }) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function togglePin() {
    setPinning(true);
    setError(null);
    try {
      onPinned(await noticesApi.setPinned(noticeId, !pinned));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Changing the pin failed. Try again.");
    } finally {
      setPinning(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await noticesApi.remove(noticeId);
      navigate("/notices", { state: { saved: "Notice deleted." } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Deleting failed. Try again.");
      setDeleting(false);
    }
  }

  return (
    <div className="mt-8 space-y-4 border-t border-rule pt-6">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-start gap-3">
        <ButtonLink to={`/organizer/notices/${noticeId}/edit`} variant="secondary">
          Edit notice
        </ButtonLink>
        <Button variant="secondary" busy={pinning} onClick={togglePin}>
          {pinned ? "Unpin" : "Pin to top"}
        </Button>
        <ConfirmAction
          label="Delete…"
          question="Delete this notice? Students will no longer see it."
          confirmLabel="Delete notice"
          cancelLabel="Keep notice"
          busy={deleting}
          onConfirm={remove}
        />
      </div>
    </div>
  );
}
