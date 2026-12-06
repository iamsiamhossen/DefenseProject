import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ContestDetails, ContestMode, ContestPhase } from "../contests/contestsApi";
import type { Scoreboard } from "../scoreboard/scoreboardApi";
import { installFakeServer, json, organizer, renderApp, student } from "../test/fakeServer";
import type { Participant } from "./participantsApi";
import { participantsCsv } from "./participantsCsv";

const contest = (phase: ContestPhase, mode: ContestMode = "Individual"): ContestDetails => ({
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
  freezeAt: null,
  isRegistrationOpen: false,
});

const participant = (overrides: Partial<Participant> = {}): Participant => ({
  registrationId: "r-1",
  name: "Anika Rahman",
  studentId: "221-15-001",
  teamId: null,
  members: [],
  registeredAt: "2030-01-02T03:00:00Z",
  status: "Active",
  statusReason: null,
  statusChangedAt: null,
  statusChangedBy: null,
  submissionCount: 3,
  solvedCount: 2,
  signals: { fullscreenExits: 0, externalPastes: 0, windowLeaves: 0, windowAwaySeconds: 0, awayNow: false },
  ...overrides,
});

const bashir = participant({ registrationId: "r-2", name: "Bashir Ahmed", studentId: "221-15-002", submissionCount: 0, solvedCount: 0 });

function server(phase: ContestPhase, list: () => Participant[], extra: Parameters<typeof installFakeServer>[0] = {}, mode: ContestMode = "Individual") {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/contests/c-1": () => json(200, { contest: contest(phase, mode), problemCount: 1 }),
    "GET /api/organizer/contests/c-1/problems": () => json(200, []),
    "GET /api/organizer/contests/c-1/participants": () => json(200, list()),
    ...extra,
  });
}

describe("participant administration", () => {
  it("lists participants with status and activity, searches on the server and filters by status", async () => {
    const withdrawn = participant({
      registrationId: "r-3",
      name: "Chen Li",
      studentId: "221-15-003",
      status: "Withdrawn",
      statusReason: "Duplicate account",
      statusChangedAt: "2030-01-03T03:00:00Z",
      statusChangedBy: "Club Organizer",
      submissionCount: 0,
      solvedCount: 0,
    });
    const calls = server("Published", () => [participant(), bashir, withdrawn], {
      "GET /api/organizer/contests/c-1/participants?search=bashir%40kyau.test": () => json(200, [bashir]),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    const table = await screen.findByRole("table", { name: "Registered students" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").slice(0, 3).map((cell) => cell.textContent))).toEqual([
      ["221-15-001", "Registered", "3 submissions, 2 solved"],
      ["221-15-002", "Registered", "No submissions"],
      ["221-15-003", expect.stringContaining("Withdrawn"), "No submissions"],
    ]);
    expect(rows[2]!.textContent).toContain("by Club Organizer: Duplicate account");
    expect(within(rows[0]!).getByRole("button", { name: "Withdraw…" })).toBeTruthy();
    expect(within(rows[2]!).getByRole("button", { name: "Reinstate…" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Withdrawn/ }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /^All/ }));

    await user.type(screen.getByLabelText("Search participants"), "bashir@kyau.test");
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    expect(calls.some((call) => call.path.endsWith("?search=bashir%40kyau.test"))).toBe(true);
  });

  it("disqualifies only with a reason and refreshes the list", async () => {
    let current = [participant()];
    const calls = server("Running", () => current, {
      "POST /api/organizer/contests/c-1/participants/r-1/disqualify": () => {
        current = [participant({ status: "Disqualified", statusReason: "Copied a solution", statusChangedAt: "2030-01-06T04:00:00Z", statusChangedBy: "Club Organizer" })];
        return json(204);
      },
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Disqualify…" }));
    expect(screen.queryByRole("button", { name: "Withdraw…" })).toBeNull();
    const form = screen.getByRole("form", { name: "Disqualify Anika Rahman" });
    await user.click(within(form).getByRole("button", { name: "Disqualify" }));
    expect(await within(form).findByText("Enter the reason. It is recorded with the change.")).toBeTruthy();

    await user.type(within(form).getByLabelText("Reason", { exact: false }), "  Copied a solution ");
    await user.click(within(form).getByRole("button", { name: "Disqualify" }));

    expect(await screen.findByText("Anika Rahman was disqualified.")).toBeTruthy();
    expect(calls.find((call) => call.path.endsWith("/disqualify"))?.body).toEqual({ reason: "Copied a solution" });
    expect(screen.getByRole("table").textContent).toContain("Disqualified");
    expect(screen.getByRole("button", { name: "Reinstate…" })).toBeTruthy();
  });

  it("shows team leaders and members and offers no changes after finalization", async () => {
    const team = participant({
      name: "Null Pointers",
      studentId: null,
      teamId: "t-1",
      members: [
        { fullName: "Leader Student", studentId: "221-15-101", isLeader: true },
        { fullName: "Member Student", studentId: "221-15-102", isLeader: false },
      ],
    });
    server("Finalized", () => [team], {}, "Team");
    renderApp("/organizer/contests/c-1");

    const table = await screen.findByRole("table", { name: "Registered teams" });
    expect(within(table).getByText("Leader Student (leader), 1 more")).toBeTruthy();
    expect(within(table).getByText("Member Student")).toBeTruthy();
    expect(within(table).queryByRole("button", { name: /…$/ })).toBeNull();
    expect(screen.getByText("The final standings are published, so registrations can no longer be changed.")).toBeTruthy();
  });

  it("shows full screen exits and external pastes in a Signals column", async () => {
    server("Running", () => [
      participant({ signals: { fullscreenExits: 3, externalPastes: 2, windowLeaves: 2, windowAwaySeconds: 725, awayNow: true } }),
      { ...bashir, signals: { fullscreenExits: 1, externalPastes: 0, windowLeaves: 0, windowAwaySeconds: 0, awayNow: false } },
      participant({ registrationId: "r-4", name: "Dipto Roy", studentId: "221-15-004" }),
    ]);
    renderApp("/organizer/contests/c-1");

    const table = await screen.findByRole("table", { name: "Registered students" });
    expect(within(table).getByRole("columnheader", { name: "Signals" })).toBeTruthy();
    const signalCells = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[3]!);
    expect(signalCells.map((cell) => [...cell.querySelectorAll(".pill")].map((pill) => pill.textContent))).toEqual([
      ["Away now", "Left the window ×2 (12m)", "Left full screen ×3", "External paste ×2"],
      ["Left full screen ×1"],
      [],
    ]);
    expect(signalCells[0]!.textContent).toContain("Away from the contest window right now. Left the contest window 2 times, 12m away in total. Left full screen 3 times. Pasted code copied from outside the site 2 times");
    expect(signalCells[2]!.textContent).toBe("–");
  });

  it("exports CSV that escapes commas and quotes and neutralizes formulas", () => {
    const csv = participantsCsv([
      participant({ name: 'Rahman, "Anika"', signals: { fullscreenExits: 3, externalPastes: 2, windowLeaves: 0, windowAwaySeconds: 0, awayNow: false } }),
      participant({ name: "=HYPERLINK(1)", studentId: null, teamId: "t-1", members: [{ fullName: "Leader", studentId: "1", isLeader: true }] }),
    ]);

    expect(csv.split("\r\n")).toEqual([
      "Name,Type,Student ID,Members,Status,Reason,Registered at,Submissions,Solved,Window leaves,Time away (seconds),Full screen exits,External pastes",
      '"Rahman, ""Anika""",Individual,221-15-001,,Active,,2030-01-02T03:00:00Z,3,2,0,0,3,2',
      "'=HYPERLINK(1),Team,,Leader (1) [leader],Active,,2030-01-02T03:00:00Z,3,2,0,0,0,0",
      "",
    ]);
  });
});

describe("disqualified participants", () => {
  it("are listed unranked on the scoreboard", async () => {
    const board: Scoreboard = {
      phase: "Running",
      startsAt: "2030-01-06T03:00:00Z",
      freezeAt: null,
      isPublicBoardFrozen: false,
      finalizedAt: null,
      problems: [{ id: "p-1", label: "A", title: "Sum" }],
      rows: [
        { rank: 1, isDisqualified: false, displayName: "Honest", solvedCount: 0, totalPenalty: 0, isMine: false, problems: [] },
        { rank: null, isDisqualified: true, displayName: "Cheater", solvedCount: 1, totalPenalty: 5, isMine: false, problems: [] },
      ],
    };
    installFakeServer({
      "GET /api/auth/me": () => json(401),
      "GET /api/contests/c-1": () => json(200, contest("Running")),
      "GET /api/contests/c-1/scoreboard": () => json(200, board),
    });
    renderApp("/contests/c-1/scoreboard");

    const rows = within(await screen.findByRole("table", { name: "Scoreboard" })).getAllByRole("row");
    expect(rows[2]!.textContent).toContain("CheaterDisqualified");
    expect(within(rows[2]!).getByLabelText("Unranked")).toBeTruthy();
  });

  it("see the reason instead of the submit panel in the workspace", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/contests/c-1": () => json(200, contest("Running")),
      "GET /api/contests/c-1/problems/p-1": () => json(200, { id: "p-1", label: "A", title: "Sum", timeLimitMs: 1000, memoryLimitKb: 65536, statement: "Print a + b.", samples: [] }),
      "GET /api/contests/c-1/participation": () =>
        json(200, { kind: "Individual", registeredAt: "2030-01-02T03:00:00Z", team: null, status: "Disqualified", statusReason: "Copied a solution" }),
      "GET /api/contests/c-1/clarifications": () => json(200, []),
      "GET /api/contests/c-1/submissions?problemId=p-1": () => json(200, []),
    });
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByText(/Your registration was disqualified by the organizers/)).toBeTruthy();
    expect(screen.getByText("Reason: Copied a solution")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
  });
});
