import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeServer, json } from "../test/fakeServer";
import { releaseFullscreen } from "./fullscreen";
import { FullscreenGate } from "./FullscreenGate";
import { rememberCopied, wasCopiedHere } from "./internalClipboard";
import { useArrivalReport, useWindowLeaveSignals } from "./useActivitySignals";

let fullscreenElement: Element | null = null;

function setFullscreen(element: Element | null) {
  fullscreenElement = element;
  document.dispatchEvent(new Event("fullscreenchange"));
}

const signalPosts = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter((call) => call.method === "POST" && call.path === "/api/contests/c-1/signals").map((call) => call.body);

beforeEach(() => {
  sessionStorage.clear();
  fullscreenElement = null;
  Object.defineProperty(document, "fullscreenEnabled", { value: true, configurable: true });
  Object.defineProperty(document, "fullscreenElement", { get: () => fullscreenElement, configurable: true });
  document.documentElement.requestFullscreen = vi.fn(async () => setFullscreen(document.documentElement));
  document.exitFullscreen = vi.fn(async () => setFullscreen(null));
});

afterEach(() => {
  releaseFullscreen("c-1");
  vi.restoreAllMocks();
});

function renderGate() {
  return render(
    <MemoryRouter>
      <FullscreenGate contestId="c-1" />
    </MemoryRouter>,
  );
}

describe("full screen gate", () => {
  it("asks to enter full screen, hides once in full screen, and reports every exit", async () => {
    const calls = installFakeServer({ "POST /api/contests/c-1/signals": () => json(204) });
    const user = userEvent.setup();
    renderGate();

    expect(screen.getByRole("dialog", { name: "This contest runs in full screen" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Enter full screen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(signalPosts(calls)).toEqual([]);

    act(() => setFullscreen(null));
    expect(await screen.findByRole("dialog", { name: "This contest runs in full screen" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Enter full screen" }));
    act(() => setFullscreen(null));

    await vi.waitFor(() => expect(signalPosts(calls)).toEqual([{ kind: "FullscreenExit" }, { kind: "FullscreenExit" }]));
  });

  it("leaves full screen without a signal when the contest is over", async () => {
    const calls = installFakeServer({ "POST /api/contests/c-1/signals": () => json(204) });
    const user = userEvent.setup();
    renderGate();
    await user.click(screen.getByRole("button", { name: "Enter full screen" }));

    act(() => releaseFullscreen("c-1"));

    await act(async () => {
      await Promise.resolve();
    });
    expect(document.exitFullscreen).toHaveBeenCalled();
    expect(signalPosts(calls)).toEqual([]);
  });

  it("says when the browser refuses full screen and stays out of the way where it isn't supported", async () => {
    installFakeServer({});
    document.documentElement.requestFullscreen = vi.fn(async () => {
      throw new Error("denied");
    });
    const user = userEvent.setup();
    const { unmount } = renderGate();
    await user.click(screen.getByRole("button", { name: "Enter full screen" }));
    expect(await screen.findByText(/didn't allow full screen/)).toBeTruthy();
    unmount();

    Object.defineProperty(document, "fullscreenEnabled", { value: false, configurable: true });
    renderGate();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("window leave signals", () => {
  let focused = true;

  beforeEach(() => {
    focused = true;
    vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  });

  function setFocus(value: boolean) {
    focused = value;
    window.dispatchEvent(new Event(value ? "focus" : "blur"));
  }

  it("reports a leave once it lasts 3 seconds, ends it on return, and ignores brief switches", async () => {
    vi.useFakeTimers();
    try {
      const calls = installFakeServer({
        "POST /api/contests/c-1/signals": () => json(200, { id: "s-1" }),
        "POST /api/contests/c-1/signals/s-1/end": () => json(204),
      });
      renderHook(() => useWindowLeaveSignals("c-1", true));
      const posts = () => calls.filter((call) => call.method === "POST").map((call) => call.path);

      setFocus(false);
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      setFocus(true);
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      expect(posts()).toEqual([]);

      setFocus(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(posts()).toEqual(["/api/contests/c-1/signals"]);

      setFocus(true);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(posts()).toEqual(["/api/contests/c-1/signals", "/api/contests/c-1/signals/s-1/end"]);
      expect(signalPosts(calls)).toEqual([{ kind: "WindowLeave" }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does nothing when not monitored", async () => {
    vi.useFakeTimers();
    try {
      const calls = installFakeServer({});
      renderHook(() => useWindowLeaveSignals("c-1", false));
      setFocus(false);
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(calls).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("internal clipboard", () => {
  it("recognizes text copied inside the site without storing the text", () => {
    rememberCopied("int main() {\r\n  return 0;\r\n}\n");

    expect(wasCopiedHere("int main() {\n  return 0;\n}")).toBe(true);
    expect(wasCopiedHere("#include <bits/stdc++.h>")).toBe(false);
    expect(wasCopiedHere("   ")).toBe(true);
    expect(sessionStorage.getItem("kyau-internal-copies")).not.toContain("main");
  });
});

describe("arrival report", () => {
  it("reports opening the contest when monitored, and nothing otherwise", async () => {
    const calls = installFakeServer({ "POST /api/contests/c-1/signals": () => json(200, { id: "s-1" }) });

    renderHook(() => useArrivalReport("c-1", false));
    expect(calls).toEqual([]);

    renderHook(() => useArrivalReport("c-1", true));
    await vi.waitFor(() => expect(signalPosts(calls)).toEqual([{ kind: "ContestOpened" }]));
  });
});
