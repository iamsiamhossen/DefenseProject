import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, organizer, renderApp, student } from "../test/fakeServer";
import type { ContestHistoryItem } from "./historyApi";

const item = (overrides: Partial<ContestHistoryItem>): ContestHistoryItem => ({
  contestId: "c-1",
  title: "KYAU Monthly Contest 12",
  mode: "Individual",
  phase: "Finalized",
  startsAt: "2030-01-06T03:00:00Z",
  endsAt: "2030-01-06T08:00:00Z",
  status: "Active",
  registeredAt: "2030-01-02T03:00:00Z",
  team: null,
  result: null,
  ...overrides,
});

describe("contest history", () => {
  it("lists the student's contests with team context, status and final result", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/me/contest-history": () =>
        json(200, [
          item({ contestId: "c-3", title: "Spring Warm-up", phase: "Published" }),
          item({ contestId: "c-2", title: "Team Selection Round", mode: "Team", phase: "Running", team: { name: "Balloon Squad", members: ["Anika Rahman", "Bashir Ahmed"] } }),
          item({ result: { rank: 3, participants: 41, solvedCount: 4, totalPenalty: 512 } }),
        ]),
    });
    renderApp("/my-contests");

    expect(await screen.findByRole("heading", { level: 1, name: "My contests" })).toBeTruthy();
    const rows = within(await screen.findByRole("table", { name: "Contests you joined" })).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").slice(1).map((cell) => cell.textContent))).toEqual([
      ["", "Individual", "Upcoming"],
      ["ScoreboardSubmissions", "Balloon SquadAnika Rahman, Bashir Ahmed", "Running"],
      ["Rank 3 of 414 problems solved, penalty 512Final standingsSubmissions", "Individual", "Results published"],
    ]);
    expect(within(rows[2]!).getByRole("link", { name: "Final standings" }).getAttribute("href")).toBe("/contests/c-1/scoreboard");
    expect(within(rows[2]!).getByRole("link", { name: "Submissions" }).getAttribute("href")).toBe("/contests/c-1/submissions");
    expect(within(rows[0]!).getByRole("link", { name: "Spring Warm-up" }).getAttribute("href")).toBe("/contests/c-3");
    expect(screen.getByRole("link", { name: "My contests" }).getAttribute("href")).toBe("/my-contests");
  });

  it("invites a student with no contests to browse them", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/me/contest-history": () => json(200, []),
    });
    renderApp("/my-contests");

    expect(await screen.findByText("You haven't registered for any contests yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse contests" }).getAttribute("href")).toBe("/contests");
  });

  it("is not offered to organizers", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests": () => json(200, []),
    });
    renderApp("/organizer/contests");

    await screen.findByRole("heading", { level: 1, name: "Manage contests" });
    expect(screen.queryByRole("link", { name: "My contests" })).toBeNull();
  });
});
