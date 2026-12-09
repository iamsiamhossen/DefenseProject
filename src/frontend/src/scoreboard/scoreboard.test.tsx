import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestMode, ContestPhase } from "../contests/contestsApi";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";
import { scoreboardRefreshMs, type Scoreboard, type ScoreboardRow } from "./scoreboardApi";

const contest = (phase: ContestPhase = "Running", mode: ContestMode = "Team"): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules: "",
  mode,
  phase,
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isRegistrationOpen: false,
});

const rows: ScoreboardRow[] = [
  {
    rank: 1,
    isDisqualified: false,
    displayName: "Balloon Squad",
    solvedCount: 2,
    totalPenalty: 87,
    isMine: false,
    problems: [
      { problemId: "p-1", isSolved: true, penalizedAttempts: 1, solvedAtMinute: 12 },
      { problemId: "p-2", isSolved: true, penalizedAttempts: 0, solvedAtMinute: 55 },
    ],
  },
  {
    rank: 2,
    isDisqualified: false,
    displayName: "Night Owls",
    solvedCount: 1,
    totalPenalty: 40,
    isMine: true,
    problems: [
      { problemId: "p-1", isSolved: true, penalizedAttempts: 0, solvedAtMinute: 40 },
      { problemId: "p-2", isSolved: false, penalizedAttempts: 3, solvedAtMinute: null },
    ],
  },
  {
    rank: 2,
    isDisqualified: false,
    displayName: "Tied Team",
    solvedCount: 1,
    totalPenalty: 40,
    isMine: false,
    problems: [
      { problemId: "p-1", isSolved: true, penalizedAttempts: 0, solvedAtMinute: 40 },
      { problemId: "p-2", isSolved: false, penalizedAttempts: 0, solvedAtMinute: null },
    ],
  },
];

const board = (overrides: Partial<Scoreboard> = {}): Scoreboard => ({
  phase: "Running",
  startsAt: "2030-01-06T03:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isPublicBoardFrozen: false,
  finalizedAt: null,
  problems: [
    { id: "p-1", label: "A", title: "Sum of Two" },
    { id: "p-2", label: "B", title: "Balloon Count" },
  ],
  rows,
  ...overrides,
});

afterEach(() => {
  vi.useRealTimers();
});

function publicServer(scoreboard: () => Scoreboard, phase: ContestPhase = "Running", mode: ContestMode = "Team") {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, student),
    "GET /api/contests/c-1": () => json(200, contest(phase, mode)),
    "GET /api/contests/c-1/scoreboard": () => json(200, scoreboard()),
    "GET /api/contests/c-1/participation": () => json(200, { kind: "None", registeredAt: null, team: null }),
    "GET /api/contests/c-1/problems": () => json(200, []),
  });
}

function cellTexts(row: HTMLElement) {
  return [...row.querySelectorAll("th, td")].map((cell) => cell.querySelector(".sr-only")?.textContent ?? cell.textContent);
}

describe("public scoreboard", () => {
  it("ranks teams with solved problems, penalties and per-problem results", async () => {
    publicServer(() => board());
    renderApp("/contests/c-1/scoreboard");

    const table = await screen.findByRole("table", { name: "Scoreboard" });
    expect(within(table).getAllByRole("columnheader").map((header) => header.querySelector(".sr-only")?.textContent ?? header.textContent)).toEqual([
      "Rank",
      "Team",
      "Score",
      " Sum of Two, solved by 3, tried by 3",
      " Balloon Count, solved by 1, tried by 2",
    ]);
    expect(within(table).getAllByRole("columnheader").slice(3).map((header) => header.querySelector("[aria-hidden=true]")?.textContent)).toEqual(["3 / 3", "1 / 2"]);
    const bodyRows = within(table).getAllByRole("row").slice(1);
    expect(bodyRows.map(cellTexts)).toEqual([
      ["1", "Balloon Squad", "2 solved, penalty 87", "Solved at minute 12 in 2 tries, first to solve", "Solved at minute 55 in 1 try, first to solve"],
      ["2", "Night OwlsYour team", "1 solved, penalty 40", "Solved at minute 40 in 1 try", "Not solved, 3 tries"],
      ["2", "Tied Team", "1 solved, penalty 40", "Solved at minute 40 in 1 try", "No counted attempts"],
    ]);
    expect(screen.getByRole("list", { name: "How to read the scoreboard" })).toBeTruthy();
    expect(screen.getByText(/Live results, refreshed every 30 seconds\. The scoreboard freezes at/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("href")).toBe("/contests/c-1");
  });

  it("explains the freeze and the final standings", async () => {
    publicServer(() => board({ phase: "Ended", isPublicBoardFrozen: true }), "Ended");
    renderApp("/contests/c-1/scoreboard");
    expect(await screen.findByText(/The scoreboard froze at .* Results of submissions made after that stay hidden/)).toBeTruthy();
  });

  it("shows the final standings of a finalized contest", async () => {
    publicServer(() => board({ phase: "Finalized", finalizedAt: "2030-01-07T03:00:00Z" }), "Finalized");
    renderApp("/contests/c-1/scoreboard");
    expect(await screen.findByText(/^Final standings, published/)).toBeTruthy();
  });

  it("waits for the contest to start and names the empty state", async () => {
    publicServer(() => board({ phase: "Published", rows: [] }), "Published");
    renderApp("/contests/c-1/scoreboard");
    expect(await screen.findByText(/The scoreboard opens when the contest starts on/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says when nobody registered", async () => {
    publicServer(() => board({ rows: [] }), "Running", "Individual");
    renderApp("/contests/c-1/scoreboard");
    expect(await screen.findByText("No students registered for this contest.")).toBeTruthy();
  });

  it("refreshes while the contest is live", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current = board();
    const calls = publicServer(() => current);
    renderApp("/contests/c-1/scoreboard");

    await screen.findByRole("table");
    current = board({ rows: [{ ...rows[1]!, rank: 1, displayName: "Night Owls" }] });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(scoreboardRefreshMs);
    });

    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    expect(calls.filter((call) => call.path === "/api/contests/c-1/scoreboard").length).toBe(2);
  });

  it("is open to visitors who are not signed in", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests/c-1": () => json(200, contest()),
      "GET /api/contests/c-1/scoreboard": () => json(200, board()),
    });
    renderApp("/contests/c-1/scoreboard");
    expect(await screen.findByRole("table", { name: "Scoreboard" })).toBeTruthy();
  });

  it.each<[ContestPhase, string | null]>([
    ["Published", null],
    ["Running", "Standings"],
    ["Finalized", "Final standings"],
  ])("links to the scoreboard from the contest page when it is %s", async (phase, label) => {
    publicServer(() => board(), phase);
    renderApp("/contests/c-1");

    await screen.findByRole("heading", { level: 1, name: "KYAU Monthly Contest 12" });
    const link = screen.queryByRole("link", { name: /^(Standings|Final standings)$/ });
    expect(link?.textContent ?? null).toBe(label);
    if (link) {
      expect(link.getAttribute("href")).toBe("/contests/c-1/scoreboard");
    }
  });
});

describe("organizer scoreboard and finalization", () => {
  function organizerServer(state: { scoreboard: Scoreboard; unresolved: number }, phase: ContestPhase, extra: Parameters<typeof installFakeServer>[0] = {}) {
    return installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest(phase), problemCount: 2 }),
      "GET /api/organizer/contests/c-1/scoreboard": () => json(200, { scoreboard: state.scoreboard, unresolvedSubmissions: state.unresolved }),
      ...extra,
    });
  }

  it("shows the live board and explains that finalization waits for the contest to end", async () => {
    organizerServer({ scoreboard: board({ isPublicBoardFrozen: true }), unresolved: 0 }, "Running");
    renderApp("/organizer/contests/c-1/scoreboard");

    expect(await screen.findByText(/You're seeing every judged submission.*frozen since .* until you finalize\./)).toBeTruthy();
    expect(screen.getByText(/You can publish the final standings after the contest ends on/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Publish final standings/ })).toBeNull();
  });

  it("sends the organizer to review unresolved submissions before finalizing", async () => {
    organizerServer({ scoreboard: board({ phase: "Ended" }), unresolved: 2 }, "Ended");
    renderApp("/organizer/contests/c-1/scoreboard");

    expect(await screen.findByText(/2 submissions still need judging or review\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review submissions" }).getAttribute("href")).toBe("/organizer/contests/c-1/submissions");
    expect(screen.queryByRole("button", { name: /Publish final standings/ })).toBeNull();
  });

  it("publishes the final standings after confirmation", async () => {
    const state = { scoreboard: board({ phase: "Ended", isPublicBoardFrozen: true }), unresolved: 0 };
    const calls = organizerServer(state, "Ended", {
      "POST /api/organizer/contests/c-1/finalize": () => {
        state.scoreboard = board({ phase: "Finalized", finalizedAt: "2030-01-07T03:00:00Z" });
        return json(200, { contest: contest("Finalized"), problemCount: 2 });
      },
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/scoreboard");

    await user.click(await screen.findByRole("button", { name: "Publish final standings…" }));
    expect(screen.getByText("Publish the final standings now? They can't be changed afterwards.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Not yet" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Publish final standings…" }));
    await user.click(screen.getByRole("button", { name: "Publish final standings" }));

    expect(await screen.findByText("The final standings are published.")).toBeTruthy();
    expect(await screen.findByText(/^Final standings, published .* They can no longer change\./)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Final standings" })).toBeNull();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual(["/api/organizer/contests/c-1/finalize"]);
  });

  it("shows why the server refused to finalize", async () => {
    organizerServer({ scoreboard: board({ phase: "Ended" }), unresolved: 0 }, "Ended", {
      "POST /api/organizer/contests/c-1/finalize": () =>
        json(400, { status: 400, detail: "Every submission must be Completed or Cancelled before finalization." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/scoreboard");

    await user.click(await screen.findByRole("button", { name: "Publish final standings…" }));
    await user.click(screen.getByRole("button", { name: "Publish final standings" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Every submission must be Completed or Cancelled before finalization.");
  });
});
