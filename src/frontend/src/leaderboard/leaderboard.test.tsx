import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";

describe("club leaderboard", () => {
  it("ranks students across published results and marks the viewer", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/leaderboard": () =>
        json(200, {
          finalizedContests: 3,
          rows: [
            { rank: 1, name: "Bashir Ahmed", contests: 3, solvedCount: 7, totalPenalty: 410, isMine: false },
            { rank: 2, name: "Anika Rahman", contests: 2, solvedCount: 5, totalPenalty: 233, isMine: true },
          ],
        }),
    });
    renderApp("/leaderboard");

    const table = await screen.findByRole("table", { name: "Club leaderboard" });
    expect(within(table).getAllByRole("row").slice(1).map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["1, gold medal", "BABashir Ahmed", "3", "7", "410"],
      ["2, silver medal", "ARAnika RahmanYou", "2", "5", "233"],
    ]);
    expect(screen.getByText("Based on 3 contests")).toBeTruthy();
    expect(screen.getByText("2 students")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Top three" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Your position" })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Leaderboard" }).getAttribute("href")).toBe("/leaderboard");
  });

  it("puts the top three on a podium, continues the table from rank 4 and shows the viewer's position", async () => {
    const row = (rank: number, name: string, solvedCount: number, totalPenalty: number, isMine = false) => ({ rank, name, contests: 2, solvedCount, totalPenalty, isMine });
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/leaderboard": () =>
        json(200, {
          finalizedContests: 2,
          rows: [row(1, "Tanvir Ahmed", 9, 300), row(1, "Rafiul Islam", 9, 300), row(3, "Sadia Akter", 8, 250), row(4, "Imran Hossain", 6, 200), row(5, "Anika Rahman", 6, 240, true)],
        }),
    });
    renderApp("/leaderboard");

    const podium = await screen.findByRole("region", { name: "Top three" });
    expect(within(podium).getAllByRole("article").map((card) => card.getAttribute("aria-label"))).toEqual(["1st: Tanvir Ahmed", "2nd: Rafiul Islam", "3rd: Sadia Akter"]);

    const table = screen.getByRole("table", { name: "Club leaderboard from rank 4" });
    expect(within(table).getAllByRole("row").slice(1).map((r) => r.querySelector("th")?.textContent)).toEqual(["IHImran Hossain", "ARAnika RahmanYou"]);
    expect(within(table).getByRole("rowheader", { name: /Anika Rahman/ }).closest("tr")?.id).toBe("my-row");

    const position = screen.getByRole("region", { name: "Your position" });
    expect(position.textContent).toContain("#5 of 5");
    expect(within(position).getByText("40 less penalty to reach #4")).toBeTruthy();
    expect(within(position).getByRole("link", { name: "Show me in the table" }).getAttribute("href")).toBe("#my-row");
  });

  it("explains an empty leaderboard to visitors", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/leaderboard": () => json(200, { finalizedContests: 0, rows: [] }) });
    renderApp("/leaderboard");

    expect(await screen.findByText("The leaderboard fills in once a contest's final standings are published.")).toBeTruthy();
  });
});
