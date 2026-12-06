import { Maximize } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "../components/Button";
import { enterFullscreen, fullscreenSupported, isFullscreen, watchFullscreen } from "./fullscreen";

export function FullscreenGate({ contestId }: { contestId: string }) {
  const supported = fullscreenSupported();
  const [full, setFull] = useState(isFullscreen);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) {
      return;
    }

    watchFullscreen(contestId);
    const update = () => setFull(isFullscreen());
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [contestId, supported]);

  if (!supported || full) {
    return null;
  }

  async function enter() {
    setError(null);
    try {
      await enterFullscreen();
    } catch {
      setError("Your browser didn't allow full screen. Try the button again, or press F11.");
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ground/95 px-4 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="fullscreen-heading" className="w-full max-w-md card px-6 py-6 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-action-soft text-action">
          <Maximize aria-hidden="true" className="size-6" />
        </span>
        <h2 id="fullscreen-heading" className="mt-4 text-lg font-semibold">
          This contest runs in full screen
        </h2>
        <p className="mt-2 text-sm text-muted">
          Stay in full screen until the contest ends. Leaving full screen, switching to another window or app, and pasting code copied from outside the site are logged for the organizers.
        </p>
        {error && <p className="mt-3 text-sm font-medium text-danger">{error}</p>}
        <div className="mt-5 flex flex-col items-center gap-3">
          <Button autoFocus onClick={enter}>
            <Maximize aria-hidden="true" />
            Enter full screen
          </Button>
          <Link to={`/contests/${contestId}/problems`} className="text-sm text-muted hover:text-action">
            Back to problems
          </Link>
        </div>
      </section>
    </div>
  );
}
