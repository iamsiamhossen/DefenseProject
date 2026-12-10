import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";

const row = (rank: number, name: string, solvedCount: number, totalPenalty: number, isMine = false, contests = 2) => ({ rank, name, contests, solvedCount, totalPenalty, isMine });

describe("club leaderboard", () => {
  it("lists every student in one ranking table with rank, name, solved, penalty and contests", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/leaderboard": () =>
        json(200, {
          finalizedContests: 3,
          rows: [row(1, "Tanvir Ahmed", 9, 300, false, 3), row(1, "Rafiul Islam", 9, 300), row(3, "Sadia Akter", 8, 250), row(4, "Imran Hossain", 6, 200), row(5, "Anika Rahman", 6, 240, true)],
        }),
    });
    renderApp("/leaderboard");

    const table = await screen.findByRole("table", { name: "Club leaderboard" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Rank", "Student", "Solved", "Penalty", "Contests"]);
    expect(within(table).getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["1, gold medal", "Tanvir Ahmed", "9", "300", "3"],
      ["1, gold medal", "Rafiul Islam", "9", "300", "2"],
      ["3, bronze medal", "Sadia Akter", "8", "250", "2"],
      ["4", "Imran Hossain", "6", "200", "2"],
      ["5", "Anika RahmanYou", "6", "240", "2"],
    ]);
    expect(within(table).getByRole("rowheader", { name: /Anika Rahman/ }).closest("tr")?.id).toBe("my-row");
    expect(screen.queryByRole("region", { name: "Top three" })).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Leaderboard" }).getAttribute("href")).toBe("/leaderboard");
  });

  it("summarizes the board in one line and links to the viewer's row", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/leaderboard": () => json(200, { finalizedContests: 3, rows: [row(1, "Bashir Ahmed", 7, 410), row(2, "Anika Rahman", 5, 233, true)] }),
    });
    renderApp("/leaderboard");

    const summary = (await screen.findByText(/Based on 3 contests/)).closest("p")!;
    expect(summary.textContent).toBe("Based on 3 contests·2 students·You're #2");
    expect(within(summary).getByRole("link", { name: "#2" }).getAttribute("href")).toBe("#my-row");
  });

  it("leaves out the viewer link for visitors", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/leaderboard": () => json(200, { finalizedContests: 1, rows: [row(1, "Bashir Ahmed", 7, 410)] }) });
    renderApp("/leaderboard");
    expect((await screen.findByText(/Based on 1 contest/)).closest("p")!.textContent).toBe("Based on 1 contest·1 student");
    expect(screen.queryByRole("link", { name: /^#/ })).toBeNull();
  });

  it("explains an empty leaderboard to visitors", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/leaderboard": () => json(200, { finalizedContests: 0, rows: [] }) });
    renderApp("/leaderboard");

    expect(await screen.findByText("The leaderboard fills in once a contest's final standings are published.")).toBeTruthy();
  });
});
