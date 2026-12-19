import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";
import { reducedMotionPageMs, scrollPauseMs, scrollStepMs, scrollStepPx } from "./BigScreenPage";
import { scoreboardRefreshMs, type Scoreboard } from "./scoreboardApi";

const contest = (phase: ContestPhase = "Running"): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules: "",
  mode: "Team",
  phase,
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isRegistrationOpen: false,
});

const board = (overrides: Partial<Scoreboard> = {}): Scoreboard => ({
  phase: "Running",
  startsAt: "2030-01-06T03:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isPublicBoardFrozen: false,
  finalizedAt: null,
  problems: [{ id: "p-1", label: "A", title: "Sum of Two" }],
  rows: [
    { rank: 1, isDisqualified: false, displayName: "Balloon Squad", solvedCount: 1, totalPenalty: 12, isMine: false, problems: [{ problemId: "p-1", isSolved: true, penalizedAttempts: 0, solvedAtMinute: 12 }] },
    { rank: 2, isDisqualified: false, displayName: "Night Owls", solvedCount: 0, totalPenalty: 0, isMine: true, problems: [] },
  ],
  ...overrides,
});

function server(load: () => Scoreboard, phase: ContestPhase = "Running", me = () => unauthorized()) {
  return installFakeServer({
    "GET /api/auth/me": me,
    "GET /api/contests/c-1": () => json(200, contest(phase)),
    "GET /api/contests/c-1/scoreboard": () => json(200, load()),
  });
}

let scrollY = 0;

function setPage(scrollHeight: number, innerHeight = 1000) {
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: innerHeight });
}

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({ matches: reduce && query.includes("reduce") })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  scrollY = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  window.scrollTo = vi.fn((options: ScrollToOptions) => {
    scrollY = options.top ?? scrollY;
  }) as unknown as typeof window.scrollTo;
  setPage(800);
  setReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
});

async function openScreen(at = "2030-01-06T05:30:00Z") {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(at));
  renderApp("/contests/c-1/scoreboard/screen");
  for (let flush = 0; flush < 50 && !screen.queryByRole("table", { name: "Scoreboard" }); flush++) {
    await act(() => vi.advanceTimersByTimeAsync(0));
  }
  screen.getByRole("table", { name: "Scoreboard" });
}

describe("big screen scoreboard", () => {
  it("shows the contest name, time left and standings without site menus, in the dark theme", async () => {
    server(() => board(), "Running", () => json(200, student));
    await openScreen();

    expect(screen.getByRole("heading", { level: 1, name: "KYAU Monthly Contest 12" })).toBeTruthy();
    expect(screen.getByText("Time left")).toBeTruthy();
    expect(screen.getByText(/^02:(30:00|29:5\d)$/)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText("Frozen")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");
    const names = within(screen.getByRole("table", { name: "Scoreboard" })).getAllByRole("rowheader").map((cell) => cell.textContent);
    expect(names).toEqual(["Balloon Squad", "Night Owls"]);
  });

  it("shows the public board as frozen", async () => {
    server(() => board({ isPublicBoardFrozen: true }));
    await openScreen("2030-01-06T07:30:00Z");
    expect(screen.getByText("Frozen")).toBeTruthy();
    expect(screen.getByText(/^00:(30:00|29:5\d)$/)).toBeTruthy();
  });

  it("shows final standings once published", async () => {
    server(() => board({ phase: "Finalized", finalizedAt: "2030-01-06T09:00:00Z" }), "Finalized");
    await openScreen("2030-01-06T10:00:00Z");
    expect(screen.getByText("Final standings")).toBeTruthy();
    expect(screen.queryByText("Time left")).toBeNull();
  });

  it("shows the phase, Dhaka date and time, and the team and problem counts", async () => {
    server(() => board());
    await openScreen();
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByText("Sun 6 Jan 2030")).toBeTruthy();
    expect(screen.getByText("11:30 GMT+6")).toBeTruthy();
    expect(screen.getByText("2 teams · 1 problem")).toBeTruthy();
  });

  it("hides the podium until someone solves a problem", async () => {
    server(() => board({ rows: board().rows.map((row) => ({ ...row, solvedCount: 0, totalPenalty: 0, problems: [] })) }));
    await openScreen();
    expect(screen.queryByRole("region", { name: "Top three" })).toBeNull();
  });

  const podiumRows = (): Scoreboard["rows"] => [
    { rank: 1, isDisqualified: false, displayName: "Balloon Squad", solvedCount: 3, totalPenalty: 80, isMine: false, problems: [] },
    { rank: 1, isDisqualified: false, displayName: "Night Owls", solvedCount: 3, totalPenalty: 80, isMine: false, problems: [] },
    { rank: 3, isDisqualified: false, displayName: "Bit Bandits", solvedCount: 2, totalPenalty: 40, isMine: false, problems: [] },
    { rank: 4, isDisqualified: false, displayName: "Late Comers", solvedCount: 1, totalPenalty: 9, isMine: false, problems: [] },
  ];

  const podiumLabels = () =>
    within(screen.getByRole("region", { name: "Top three" }))
      .getAllByRole("article")
      .map((card) => [card.querySelector("p")!.textContent, within(card).getByRole("heading").textContent]);

  it("labels the podium by place only before the final standings, with tied ranks sharing a place", async () => {
    server(() => board({ phase: "Ended", rows: podiumRows() }), "Ended");
    await openScreen("2030-01-06T08:30:00Z");
    expect(screen.getByText("ENDED")).toBeTruthy();
    expect(podiumLabels()).toEqual([
      ["01", "Balloon Squad"],
      ["01", "Night Owls"],
      ["03", "Bit Bandits"],
    ]);
  });

  it("names the champion, runner-up and third once the contest is finalized", async () => {
    const rows = podiumRows().map((row, index) => ({ ...row, rank: index + 1 }));
    server(() => board({ phase: "Finalized", finalizedAt: "2030-01-06T09:00:00Z", rows }), "Finalized");
    await openScreen("2030-01-06T10:00:00Z");
    expect(screen.getByText("FINAL")).toBeTruthy();
    expect(podiumLabels()).toEqual([
      ["01 · Champion", "Balloon Squad"],
      ["02 · Runner-up", "Night Owls"],
      ["03 · Third", "Bit Bandits"],
    ]);
    const [solved] = within(screen.getByRole("region", { name: "Top three" })).getAllByRole("article") as [HTMLElement];
    expect(within(solved).getByText("3")).toBeTruthy();
    expect(within(solved).getByText("80")).toBeTruthy();
  });

  it("marks first solves in gold", async () => {
    server(() => board());
    await openScreen();
    const star = within(screen.getByRole("table", { name: "Scoreboard" })).getByText("★");
    expect(star.className).toContain("bg-amber-400");
  });

  it("refreshes every 30 seconds while visible", async () => {
    const calls = server(() => board());
    await openScreen();
    const loads = () => calls.filter((call) => call.path === "/api/contests/c-1/scoreboard").length;
    expect(loads()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(scoreboardRefreshMs));
    expect(loads()).toBe(2);

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    try {
      await act(() => vi.advanceTimersByTimeAsync(2 * scoreboardRefreshMs));
      expect(loads()).toBe(2);
    } finally {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    }
  });

  it("does not scroll when every row fits", async () => {
    server(() => board());
    await openScreen();
    await act(() => vi.advanceTimersByTimeAsync(scrollPauseMs + 10 * scrollStepMs));
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls slowly down, pauses at the bottom, then returns to the top", async () => {
    setPage(1100);
    server(() => board());
    await openScreen();

    await act(() => vi.advanceTimersByTimeAsync(scrollPauseMs - scrollStepMs));
    expect(scrollY).toBe(0);
    await act(() => vi.advanceTimersByTimeAsync(10 * scrollStepMs));
    expect(scrollY).toBe(10 * scrollStepPx);

    await act(() => vi.advanceTimersByTimeAsync(60 * scrollStepMs));
    expect(scrollY).toBe(100);
    await act(() => vi.advanceTimersByTimeAsync(scrollPauseMs - 30 * scrollStepMs));
    expect(scrollY).toBe(100);
    await act(() => vi.advanceTimersByTimeAsync(40 * scrollStepMs));
    expect(scrollY).toBe(0);
  });

  it("turns a page at a time when reduced motion is preferred", async () => {
    setReducedMotion(true);
    setPage(2500);
    server(() => board());
    await openScreen();

    await act(() => vi.advanceTimersByTimeAsync(reducedMotionPageMs));
    expect(scrollY).toBeGreaterThan(500);
    const firstPage = scrollY;
    await act(() => vi.advanceTimersByTimeAsync(reducedMotionPageMs));
    expect(scrollY).toBeGreaterThan(firstPage);
  });
});
