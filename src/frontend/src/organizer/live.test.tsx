import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails } from "../contests/contestsApi";
import { installFakeServer, json, organizer, renderApp } from "../test/fakeServer";
import { liveRefreshMs, type LiveOperations } from "./liveApi";

const contest: ContestDetails = {
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules: "",
  mode: "Individual",
  phase: "Running",
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isRegistrationOpen: false,
};

const live = (overrides: Partial<LiveOperations> = {}): LiveOperations => ({
  phase: "Running",
  serverTime: "2030-01-06T04:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isPublicBoardFrozen: false,
  participants: { registered: 12, active: 9, disqualified: 1 },
  queue: { pending: 2, processing: 1, awaitingRemoteVerdict: 0, failed: 0, completed: 40, cancelled: 1, oldestWaitingAt: "2030-01-06T03:59:30Z", lastJudgedAt: "2030-01-06T03:59:50Z" },
  problems: [
    { id: "p-1", label: "A", title: "Sum of Two", attempts: 20, judged: 18, accepted: 9, solvedBy: 8, firstSolve: { name: "Null Pointers", minute: 4 } },
    { id: "p-2", label: "B", title: "Balloon Count", attempts: 0, judged: 0, accepted: 0, solvedBy: 0, firstSolve: null },
  ],
  bucketMinutes: 10,
  timeline: [
    { startMinute: 0, accepted: 2, other: 5 },
    { startMinute: 10, accepted: 3, other: 4 },
  ],
  notArrived: [],
  ...overrides,
});

function server(load: () => LiveOperations) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/contests/c-1": () => json(200, { contest, problemCount: 2 }),
    "GET /api/organizer/contests/c-1/live": () => json(200, load()),
  });
}

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

describe("live operations dashboard", () => {
  it("shows the clock, queue, problem statistics and pace", async () => {
    server(() => live());
    renderApp("/organizer/contests/c-1/live");

    expect(await screen.findByRole("heading", { level: 1, name: "Live operations" })).toBeTruthy();
    expect(screen.getByText("Judging is keeping up and no submission has failed.")).toBeTruthy();
    const clock = screen.getByRole("region", { name: "Contest clock" });
    expect(within(clock).getByText("Time remaining")).toBeTruthy();
    expect(within(clock).getByRole("timer").getAttribute("aria-label")).toMatch(/^Time remaining (4 hours, 0 minutes, 0 seconds|3 hours, 59 minutes, \d+ seconds?)$/);
    expect(within(clock).getByText("Submitted at least once").nextSibling?.textContent).toBe("9");

    const queue = screen.getByRole("region", { name: "Judging queue" });
    expect(within(queue).getByText("Pending").nextSibling?.textContent).toBe("2");
    expect(within(queue).getByText("Judged").nextSibling?.textContent).toBe("40");

    const rows = within(screen.getByRole("table", { name: "Problem statistics" })).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["20", "9", "8", "50%", "Null Pointers at minute 4"],
      ["0", "0", "0", "–", "Not solved yet"],
    ]);

    const pace = within(screen.getByRole("table", { name: "Submissions per interval" })).getAllByRole("row").slice(1);
    expect(pace.map((row) => row.textContent)).toEqual(["Minutes 0–925", "Minutes 10–1934"]);
    expect(screen.getByRole("img", { name: /Submissions per interval/ })).toBeTruthy();
  });

  it("flags failed and slow judging", async () => {
    server(() => live({ queue: { ...live().queue, failed: 2, oldestWaitingAt: "2030-01-06T03:55:00Z" } }));
    renderApp("/organizer/contests/c-1/live");

    expect(await screen.findByText("2 submissions failed to judge.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review and retry" }).getAttribute("href")).toBe("/organizer/contests/c-1/submissions");
    expect(screen.getByText("Judging is slow: the oldest waiting submission has waited 5 minutes.")).toBeTruthy();
  });

  it("refreshes every 10 seconds and pauses while the tab is hidden", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pending = 2;
    const calls = server(() => live({ queue: { ...live().queue, pending } }));
    renderApp("/organizer/contests/c-1/live");
    await screen.findByRole("heading", { level: 1, name: "Live operations" });
    const liveCalls = () => calls.filter((call) => call.path === "/api/organizer/contests/c-1/live").length;
    expect(liveCalls()).toBe(1);

    pending = 7;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(liveRefreshMs);
    });
    expect(liveCalls()).toBe(2);
    expect(within(screen.getByRole("region", { name: "Judging queue" })).getByText("Pending").nextSibling?.textContent).toBe("7");

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(liveRefreshMs * 3);
    });
    expect(liveCalls()).toBe(2);
  });
});

describe("not arrived", () => {
  it("lists participants and teams who haven't opened the contest", async () => {
    server(() =>
      live({
        notArrived: [
          { registrationId: "r-1", name: "Bashir Ahmed", members: [] },
          { registrationId: "r-2", name: "Null Pointers", members: ["Anika Rahman", "Karim Uddin"] },
        ],
      }),
    );
    renderApp("/organizer/contests/c-1/live");

    const panel = await screen.findByRole("region", { name: "Not arrived" });
    expect(within(panel).getByText("2 participants haven't opened a problem since the contest started.", { exact: false })).toBeTruthy();
    expect(within(panel).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Bashir Ahmed", "Null PointersAnika Rahman, Karim Uddin"]);
  });

  it("says when everyone has arrived", async () => {
    server(() => live());
    renderApp("/organizer/contests/c-1/live");
    expect(within(await screen.findByRole("region", { name: "Not arrived" })).getByText("Every active participant has opened the contest.")).toBeTruthy();
  });

  it("is not shown before the contest starts", async () => {
    server(() => live({ phase: "Published" }));
    renderApp("/organizer/contests/c-1/live");
    expect(await screen.findByRole("heading", { name: "Live operations" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Not arrived" })).toBeNull();
  });
});

describe("big screen link", () => {
  it("opens the projector scoreboard in a new tab", async () => {
    server(() => live());
    renderApp("/organizer/contests/c-1/live");
    const link = await screen.findByRole("link", { name: /Big screen/ });
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/contests/c-1/scoreboard/screen", "_blank"]);
  });
});
