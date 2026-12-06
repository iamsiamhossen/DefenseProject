import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ContestListItem, ContestPhase } from "../contests/contestsApi";
import { practiceLibraryId } from "../practice/practiceApi";
import { installFakeServer, json, organizer, renderApp } from "../test/fakeServer";

const queue = {
  serverTime: "2026-11-30T10:00:00Z",
  judge0Configured: true,
  pending: 0,
  processing: 0,
  awaitingRemoteVerdict: 0,
  failed: 0,
  oldestWaitingAt: null,
  lastJudgedAt: null,
};

const contest = (id: string, title: string, phase: ContestPhase, extra: Partial<ContestListItem> = {}): ContestListItem => ({
  id,
  title,
  mode: "Individual",
  phase,
  registrationOpensAt: "2026-11-20T03:00:00Z",
  registrationClosesAt: "2026-11-25T03:00:00Z",
  startsAt: "2026-11-30T09:00:00Z",
  endsAt: "2026-11-30T14:00:00Z",
  isRegistrationOpen: false,
  problemCount: 3,
  participantCount: 12,
  ...extra,
});

const contests = [
  contest("c-run", "Monthly 13", "Running"),
  contest("c-end", "Monthly 12", "Ended"),
  contest("c-up", "Weekly 5", "Published", { participantCount: 1 }),
  contest("c-draft", "Intro Cup", "Draft", { problemCount: 0, participantCount: 0 }),
  contest("c-done", "Monthly 11", "Finalized"),
];

const signals = { fullscreenExits: 0, externalPastes: 0, windowLeaves: 0, windowAwaySeconds: 0, awayNow: false };
const participant = (name: string, extra: object = {}) => ({
  registrationId: `r-${name}`,
  name,
  studentId: null,
  teamId: null,
  members: [],
  registeredAt: "2026-11-21T03:00:00Z",
  status: "Active",
  statusReason: null,
  statusChangedAt: null,
  statusChangedBy: null,
  submissionCount: 0,
  solvedCount: 0,
  signals,
  ...extra,
});
const runningParticipants = [
  participant("Anika Rahman", { signals: { ...signals, windowLeaves: 2, windowAwaySeconds: 40, awayNow: true } }),
  participant("Bashir Ahmed", { signals: { ...signals, fullscreenExits: 1, externalPastes: 1 } }),
  participant("Chaity Das"),
  participant("Withdrawn Student", { status: "Withdrawn", signals: { ...signals, awayNow: true } }),
];

function server(overview = { pendingStudents: 3, openClarifications: [{ contestId: "c-run", title: "Monthly 13", open: 2 }], judge: { ...queue, failed: 1 } }, list = contests) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/overview": () => json(200, overview),
    "GET /api/organizer/contests": () => json(200, list),
    "GET /api/organizer/contests/c-run/participants": () => json(200, runningParticipants),
  });
}

describe("organizer dashboard", () => {
  it("replaces the public homepage for organizers, with quick actions", async () => {
    server();
    renderApp("/");

    expect(await screen.findByRole("heading", { level: 1, name: "Organizer dashboard" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Solve the problem/ })).toBeNull();
    const actions = within(screen.getByRole("navigation", { name: "Quick actions" })).getAllByRole("link");
    expect(actions.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["New contest", "/organizer/contests/new"],
      ["Practice problem", `/organizer/contests/${practiceLibraryId}/problems/new/internal`],
      ["Publish notice", "/organizer/notices/new"],
      ["Write blog post", "/organizer/blog/new"],
    ]);
  });

  it("never flashes the public homepage while the session is still being checked", async () => {
    server();
    renderApp("/");

    expect(screen.queryByRole("heading", { name: /Solve the problem/ })).toBeNull();
    expect(screen.getByText("Checking your session")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: "Organizer dashboard" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Solve the problem/ })).toBeNull();
  });

  it("shows what needs attention, each linking to the page that resolves it", async () => {
    server();
    renderApp("/");

    const strip = await screen.findByRole("region", { name: "Needs your attention" });
    const links = await within(strip).findAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["3students to approveReview new accounts", "/organizer/students?status=Pending"],
      ["2unanswered questionsMonthly 13 (2)", "/organizer/contests/c-run/clarifications"],
      ["1judge warning1 failed", "/organizer/judging"],
    ]);
  });

  it("groups unfinished contests by their next step and leaves finalized ones out", async () => {
    server();
    renderApp("/");

    const panel = await screen.findByRole("region", { name: "Contests" });
    await within(panel).findByText("Monthly 12");
    expect(within(panel).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Waiting for final standings (1)",
      "Upcoming (1)",
      "Drafts (1)",
    ]);
    expect(within(panel).getAllByRole("link").map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual([
      ["Registrations for Monthly 12: 12", "/organizer/contests/c-end#participants"],
      ["Review and finalize: Monthly 12", "/organizer/contests/c-end"],
      ["Registrations for Weekly 5: 1", "/organizer/contests/c-up#participants"],
      ["Manage: Weekly 5", "/organizer/contests/c-up"],
      ["Continue: Intro Cup", "/organizer/contests/c-draft"],
    ]);
    expect(within(panel).getByText(/1 registered/)).toBeTruthy();
    expect(within(panel).getByText("No problems yet")).toBeTruthy();
    expect(within(panel).queryByText("Monthly 11")).toBeNull();
  });

  it("never repeats a link within the dashboard", async () => {
    server();
    renderApp("/");

    await within(await screen.findByRole("region", { name: "Contests" })).findByText("Monthly 12");
    await screen.findByText(/Away now:/);
    await within(screen.getByRole("region", { name: "Needs your attention" })).findAllByRole("link");
    const hrefs = within(screen.getByRole("main")).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs.length).toBe(new Set(hrefs).size);
  });

  it("watches running contests for participants who are away or have activity signals", async () => {
    server();
    renderApp("/");

    const live = await screen.findByRole("article", { name: "Monthly 13" });
    await within(live).findByText(/Away now:/);
    const figures = Object.fromEntries([...live.querySelectorAll("dt")].map((term) => [term.textContent, term.nextElementSibling?.textContent]));
    expect(figures).toEqual({ Competing: "3", "Away now": "1", "With signals": "2", "Window leaves": "2", "Full screen exits, pastes": "1, 1" });
    expect(within(live).getByText(/Away now:/).parentElement?.textContent).toBe("Away now: Anika Rahman");
    expect(within(live).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Signals", "/organizer/contests/c-run#participants"],
      ["Live view", "/organizer/contests/c-run/live"],
    ]);
  });

  it("keeps calm tiles without links and explains an empty contest list", async () => {
    server({ pendingStudents: 0, openClarifications: [], judge: queue }, [contest("c-done", "Monthly 11", "Finalized")]);
    renderApp("/");

    const strip = await screen.findByRole("region", { name: "Needs your attention" });
    await within(strip).findByText("No accounts waiting");
    expect(within(strip).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/organizer/judging"]);
    expect(within(strip).getByRole("link", { name: /Judge healthy/ })).toBeTruthy();
    expect(await screen.findByText(/No running, upcoming, unfinished or draft contests/)).toBeTruthy();
  });

  it("offers a retry when the overview fails", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/overview": () => json(500, {}),
      "GET /api/organizer/contests": () => json(200, []),
    });
    renderApp("/");

    expect(await screen.findByText(/The organizer overview didn't load/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("lets organizers preview the public homepage and return", async () => {
    const calls = server();
    renderApp("/?preview=student");

    expect(await screen.findByText("You're previewing the public homepage.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to your dashboard" }).getAttribute("href")).toBe("/");
    expect(screen.queryByRole("heading", { name: "Organizer dashboard" })).toBeNull();
    expect(calls.some((call) => call.path === "/api/organizer/overview")).toBe(false);
  });
});
