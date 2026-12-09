import { useCallback, useEffect } from "react";
import { rememberCopied } from "./internalClipboard";
import { signalsApi } from "./signalsApi";

export const minimumWindowLeaveMs = 3_000;

function isAway(): boolean {
  return document.visibilityState === "hidden" || !document.hasFocus();
}

export function useArrivalReport(contestId: string, enabled: boolean): void {
  useEffect(() => {
    if (enabled) {
      signalsApi.report(contestId, "ContestOpened").catch(() => undefined);
    }
  }, [contestId, enabled]);
}

export function useWindowLeaveSignals(contestId: string, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    let away = false;
    let timer: number | undefined;
    let opened: Promise<string | null> | null = null;

    const start = () => {
      if (away) {
        return;
      }

      away = true;
      timer = window.setTimeout(() => {
        timer = undefined;
        opened = signalsApi.report(contestId, "WindowLeave").then(
          (result) => result.id,
          () => null,
        );
      }, minimumWindowLeaveMs);
    };

    const finish = (keepalive: boolean) => {
      if (!away) {
        return;
      }

      away = false;
      window.clearTimeout(timer);
      timer = undefined;
      const pending = opened;
      opened = null;
      void pending?.then(async (id) => {
        if (id) {
          await signalsApi.endWindowLeave(contestId, id, keepalive).catch(() => undefined);
        }
      });
    };

    const update = () => (isAway() ? start() : finish(false));
    const leave = () => finish(true);

    if (isAway()) {
      start();
    }

    document.addEventListener("visibilitychange", update);
    window.addEventListener("blur", update);
    window.addEventListener("focus", update);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("blur", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("pagehide", leave);
      finish(true);
    };
  }, [contestId, enabled]);
}

export function useExternalPasteReporter(contestId: string, enabled: boolean): (() => void) | undefined {
  const report = useCallback(() => {
    signalsApi.report(contestId, "ExternalPaste").catch(() => undefined);
  }, [contestId]);
  return enabled ? report : undefined;
}

export function useInternalCopyTracking(): void {
  useEffect(() => {
    const remember = (event: ClipboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".monaco-editor")) {
        return;
      }

      const text = window.getSelection()?.toString();
      if (text) {
        rememberCopied(text);
      }
    };

    document.addEventListener("copy", remember, true);
    document.addEventListener("cut", remember, true);
    return () => {
      document.removeEventListener("copy", remember, true);
      document.removeEventListener("cut", remember, true);
    };
  }, []);
}
