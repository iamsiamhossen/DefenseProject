import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { MyParticipation } from "../participation/participationApi";
import { installFakeServer, json, organizer, renderApp, student } from "../test/fakeServer";
import type { ContestDetails, ContestPhase } from "./contestsApi";

const contest = (phase: ContestPhase, rules = ""): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules,
  mode: "Individual",
  phase,
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: null,
  isRegistrationOpen: false,
});

const registered: MyParticipation = { kind: "Individual", registeredAt: "2030-01-02T03:00:00Z", team: null, status: "Active" };

function server(details: ContestDetails, me = () => json(200, student)) {
  return installFakeServer({
    "GET /api/auth/me": me,
    "GET /api/contests/c-1": () => json(200, details),
    "GET /api/contests/c-1/participation": () => json(200, registered),
    "GET /api/contests/c-1/problems": () => json(200, [{ id: "p-1", label: "A", title: "Sum of Two", timeLimitMs: 1000, memoryLimitKb: 65536 }]),
    "GET /api/contests/c-1/submissions": () => json(200, []),
    "GET /api/contests/c-1/clarifications": () => json(200, []),
    "GET /api/contests/c-1/scoreboard": () =>
      json(200, { phase: details.phase, startsAt: details.startsAt, freezeAt: null, isPublicBoardFrozen: false, finalizedAt: null, problems: [], rows: [] }),
  });
}

describe("contest arena", () => {
  it("splits a running contest into Problems, Standings and Overview pages", async () => {
    server(contest("Running"));
    const user = userEvent.setup();
    const router = renderApp("/contests/c-1/problems");

    const nav = await screen.findByRole("navigation", { name: "Contest" });
    expect(within(nav).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("aria-current")])).toEqual([
      ["Problems", "page"],
      ["Standings", null],
      ["Overview", null],
    ]);
    expect(await screen.findByRole("table", { name: "Contest problems" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Rules" })).toBeNull();

    await user.click(within(nav).getByRole("link", { name: "Overview" }));
    expect(router.state.location.pathname).toBe("/contests/c-1");
    expect(await screen.findByRole("heading", { name: "Rules" })).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Contest problems" })).toBeNull();

    await user.click(within(screen.getByRole("navigation", { name: "Contest" })).getByRole("link", { name: "Standings" }));
    expect(router.state.location.pathname).toBe("/contests/c-1/scoreboard");
  });

  it("sends visitors of the problems page back to the overview before the start", async () => {
    server(contest("Published"));
    const router = renderApp("/contests/c-1/problems");

    expect(await screen.findByRole("heading", { level: 1, name: "KYAU Monthly Contest 12" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/contests/c-1");
    expect(screen.queryByRole("navigation", { name: "Contest" })).toBeNull();
  });

  it("points organizers to the organizer page instead of listing problems", async () => {
    server(contest("Running"), () => json(200, organizer));
    renderApp("/contests/c-1/problems");

    expect((await screen.findByRole("link", { name: "Open organizer contest page" })).getAttribute("href")).toBe("/organizer/contests/c-1");
  });
});

describe("contest rules", () => {
  it("always shows the standard rules and adds the contest's own rules under them", async () => {
    server(contest("Published", "Bring your student ID.\nNo phones on the desk."));
    renderApp("/contests/c-1");

    const rules = (await screen.findByRole("heading", { name: "Rules" })).closest("section")!;
    const items = within(rules).getAllByRole("listitem").map((item) => item.textContent);
    expect(items[0]).toBe("You compete alone. Don't work with anyone else.");
    expect(items.some((item) => item?.includes("20 minutes for each earlier Wrong Answer"))).toBe(true);
    expect(items).toContain("Write your code in the platform editor; code pasted from outside the site is recorded.");
    expect(items).toContain("The problem page runs in full screen during the contest. Leaving full screen and switching to another window or app are logged for the organizers.");
    expect(items.some((item) => item?.includes("scoreboard freezes"))).toBe(false);
    expect(within(rules).getByRole("heading", { name: "For this contest" })).toBeTruthy();
    expect(within(rules).getByText(/Bring your student ID\./).textContent).toBe("Bring your student ID.\nNo phones on the desk.");
  });

  it("shows only the standard rules when the contest adds none", async () => {
    server(contest("Published"));
    renderApp("/contests/c-1");

    const rules = (await screen.findByRole("heading", { name: "Rules" })).closest("section")!;
    expect(within(rules).queryByRole("heading", { name: "For this contest" })).toBeNull();
  });
});
