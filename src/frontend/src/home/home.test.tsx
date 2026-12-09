import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";

afterEach(() => {
  vi.useRealTimers();
});

const contest = { id: "c-1", title: "Monthly 12", mode: "Individual", phase: "Finalized", registrationOpensAt: "2026-11-01T00:00:00Z", registrationClosesAt: "2026-11-02T00:00:00Z", startsAt: "2026-11-03T00:00:00Z", endsAt: "2026-11-03T05:00:00Z", isRegistrationOpen: false, problemCount: 3, participantCount: 20 };
const board = { finalizedContests: 2, rows: [{ rank: 1, name: "Anika Rahman", contests: 2, solvedCount: 5, totalPenalty: 310, isMine: false }, { rank: 2, name: "Bashir Ahmed", contests: 2, solvedCount: 4, totalPenalty: 205, isMine: false }] };

describe("home page", () => {
  it("features the next contest with a countdown, the club standings and the latest notices and posts", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-01T00:00:00Z") });
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () =>
        json(200, [
          contest,
          { ...contest, id: "c-3", title: "Monthly 14", phase: "Published", startsAt: "2026-12-09T09:00:00Z", endsAt: "2026-12-09T11:00:00Z" },
          { ...contest, id: "c-2", title: "Monthly 13", phase: "Published", startsAt: "2026-12-01T02:30:05Z", endsAt: "2026-12-01T04:30:05Z" },
        ]),
      "GET /api/leaderboard": () => json(200, board),
      "GET /api/notices": () => json(200, [{ id: "n-1", title: "Practice session on Friday", author: "Club Organizer", publishedAt: "2026-11-28T09:00:00Z", updatedAt: null }]),
      "GET /api/blog": () => json(200, []),
    });
    renderApp("/");

    expect(await screen.findByRole("heading", { level: 1, name: "From Wrong Answer to Accepted" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "CP CHAPTER, KYAU" }).getAttribute("href")).toBe("/");

    const next = await screen.findByRole("region", { name: "Monthly 13" });
    expect(within(next).getByRole("timer").getAttribute("aria-label")).toBe("Starts in 2 hours, 30 minutes, 5 seconds");
    expect(within(next).getByRole("link", { name: /Contest details/ }).getAttribute("href")).toBe("/contests/c-2");

    const upcoming = screen.getByRole("region", { name: "Also coming up" });
    expect(within(upcoming).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/contests", "/contests/c-3"]);

    const standings = await screen.findByRole("region", { name: "Club standings" });
    const table = within(standings).getByRole("table", { name: "Club standings" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Rank", "Student", "Solved", "Penalty"]);
    expect(within(table).getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["1, gold medal", "Anika Rahman2 contests", "5", "310"],
      ["2, silver medal", "Bashir Ahmed2 contests", "4", "205"],
    ]);

    const notices = await screen.findByRole("region", { name: "Latest notices" });
    expect(within(notices).getByRole("link", { name: /Practice session on Friday/ }).getAttribute("href")).toBe("/notices/n-1");
    expect(within(await screen.findByRole("region", { name: "From the blog" })).getByText("No posts yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create student account" }).getAttribute("href")).toBe("/register");
  });

  it("sends participants of a running contest straight to its problems", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-12-01T00:00:00Z") });
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () => json(200, [{ ...contest, phase: "Running", startsAt: "2026-11-30T23:00:00Z", endsAt: "2026-12-01T01:00:00Z" }]),
    });
    renderApp("/");

    const next = await screen.findByRole("region", { name: "Monthly 12" });
    expect(within(next).getByText("Running now")).toBeTruthy();
    expect(within(next).getByRole("timer").getAttribute("aria-label")).toBe("Ends in 1 hour, 0 minutes, 0 seconds");
    expect(within(next).getByRole("link", { name: /Open problems/ }).getAttribute("href")).toBe("/contests/c-1/problems");
  });

  it("points to practice when no contest is scheduled", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => json(200, [contest]) });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "No contest is scheduled right now" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Go to practice/ }).getAttribute("href")).toBe("/practice");
    expect(screen.queryByRole("region", { name: "Also coming up" })).toBeNull();
  });

  it("hides the contest, standings and latest lists when they can't load", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });
    renderApp("/");

    await screen.findByRole("link", { name: "Create student account" });
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.queryByRole("region", { name: "Latest notices" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Club standings" })).getByText(/Standings appear once a contest publishes/)).toBeTruthy();
    expect(screen.getByRole("table", { name: "Example standings" })).toBeTruthy();
  });

  it("offers role-specific next steps when signed in", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student) });
    renderApp("/");

    expect((await screen.findByRole("link", { name: /Start practising/ })).getAttribute("href")).toBe("/practice");
    expect(screen.getByRole("link", { name: /See your contests/ }).getAttribute("href")).toBe("/my-contests");
  });

  it("never shows or loads the organizer dashboard for students", async () => {
    const calls = installFakeServer({ "GET /api/auth/me": () => json(200, student) });
    renderApp("/");

    await screen.findByRole("link", { name: /Start practising/ });
    expect(screen.queryByRole("heading", { name: "Organizer dashboard" })).toBeNull();
    expect(calls.some((call) => call.path.startsWith("/api/organizer/"))).toBe(false);
  });

  it("explains standings with a worked example and the penalty step by step", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });
    renderApp("/");

    const table = await screen.findByRole("table", { name: "Example standings" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1, 4)
        .map((row) => [...row.querySelectorAll("th, td")].slice(0, 3).map((cell, index) => (index > 0 && cell.querySelector(".sr-only")?.textContent) || cell.textContent)),
    ).toEqual([
      ["1, gold medal", "Null Pointers", "3 solved, penalty 194"],
      ["1, gold medal", "Off By One", "3 solved, penalty 194"],
      ["3, bronze medal", "Segfault Squad", "2 solved, penalty 98"],
    ]);
    const breakdown = screen.getByRole("complementary", { name: "Null Pointers' penalty, step by step" });
    expect(within(breakdown).getByText("12 min + 1 × 20")).toBeTruthy();
    expect(within(breakdown).getByText("Total penalty").textContent).toBe("Total penalty194");
  });
});
