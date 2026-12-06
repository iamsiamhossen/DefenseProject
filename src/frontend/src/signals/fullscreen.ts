import { signalsApi } from "./signalsApi";

let watchedContestId: string | null = null;
let listening = false;
let wasFullscreen = false;

export function fullscreenSupported(): boolean {
  return document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === "function";
}

export function isFullscreen(): boolean {
  return document.fullscreenElement != null;
}

function onChange() {
  const now = isFullscreen();
  if (wasFullscreen && !now && watchedContestId) {
    signalsApi.report(watchedContestId, "FullscreenExit").catch(() => undefined);
  }

  wasFullscreen = now;
}

export function watchFullscreen(contestId: string): void {
  watchedContestId = contestId;
  wasFullscreen = isFullscreen();
  if (!listening) {
    document.addEventListener("fullscreenchange", onChange);
    listening = true;
  }
}

export async function enterFullscreen(): Promise<void> {
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
}

export function releaseFullscreen(contestId: string): void {
  if (watchedContestId !== contestId) {
    return;
  }

  watchedContestId = null;
  if (isFullscreen()) {
    document.exitFullscreen().catch(() => undefined);
  }
}
