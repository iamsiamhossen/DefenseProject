import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ContestDetails, ContestMode } from "../contests/contestsApi";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";
import type { MyParticipation, MyTeam } from "./participationApi";

const contest = (mode: ContestMode, isRegistrationOpen = true): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  mode,
  phase: "Published",
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: null,
  isRegistrationOpen,
});

const none: MyParticipation = { kind: "None", registeredAt: null, team: null };
const individual: MyParticipation = { kind: "Individual", registeredAt: "2030-01-02T03:00:00Z", team: null };

const leaderTeam: MyTeam = {
  id: "t-1",
  name: "Null Pointers",
  isLeader: true,
  inviteCode: "ABCD234XYZ",
  members: [
    { userId: student.id, fullName: student.fullName, isLeader: true, joinedAt: "2030-01-02T03:00:00Z" },
    { userId: "u-2", fullName: "Bashir Ahmed", isLeader: false, joinedAt: "2030-01-02T04:00:00Z" },
  ],
};

const memberTeam: MyTeam = {
  ...leaderTeam,
  isLeader: false,
  inviteCode: null,
  members: [
    { userId: "u-1", fullName: "Chayan Roy", isLeader: true, joinedAt: "2030-01-02T03:00:00Z" },
    { userId: student.id, fullName: student.fullName, isLeader: false, joinedAt: "2030-01-02T04:00:00Z" },
  ],
};

const teamParticipation = (team: MyTeam): MyParticipation => ({ kind: "Team", registeredAt: "2030-01-02T03:00:00Z", team });

function server(details: ContestDetails, participation: MyParticipation, extra: Parameters<typeof installFakeServer>[0] = {}, me = () => json(200, student)) {
  return installFakeServer({
    "GET /api/auth/me": me,
    "GET /api/contests/c-1": () => json(200, details),
    "GET /api/contests/c-1/participation": () => json(200, participation),
    ...extra,
  });
}

describe("participation panel visibility", () => {
  it("asks anonymous visitors to sign in while registration is open", async () => {
    server(contest("Individual"), none, {}, unauthorized);

    renderApp("/contests/c-1");

    const link = await screen.findByRole("link", { name: "Sign in to register" });
    expect(link.getAttribute("href")).toBe("/sign-in?returnTo=%2Fcontests%2Fc-1");
  });

  it("shows nothing to anonymous visitors once registration has closed", async () => {
    server(contest("Individual", false), none, {}, unauthorized);

    renderApp("/contests/c-1");

    await screen.findByRole("heading", { name: "KYAU Monthly Contest 12" });
    expect(screen.queryByRole("heading", { name: "Your participation" })).toBeNull();
  });

  it("shows nothing to organizers", async () => {
    const calls = server(contest("Individual"), none, {}, () => json(200, organizer));

    renderApp("/contests/c-1");

    await screen.findByRole("heading", { name: "KYAU Monthly Contest 12" });
    expect(screen.queryByRole("heading", { name: "Your participation" })).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/participation"))).toBe(false);
  });
});

describe("individual registration", () => {
  it("registers and withdraws after confirming", async () => {
    const calls = server(contest("Individual"), none, {
      "POST /api/contests/c-1/registration": () => json(200, individual),
      "DELETE /api/contests/c-1/registration": () => json(200, none),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Register" }));
    expect(await screen.findByText("You're registered for this contest.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Withdraw…" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Withdraw registration" }));

    expect(await screen.findByRole("button", { name: "Register" })).toBeTruthy();
    expect(calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/contests/c-1/registration",
      "DELETE /api/contests/c-1/registration",
    ]);
  });

  it("explains when registration is not open", async () => {
    server(contest("Individual", false), none);

    renderApp("/contests/c-1");

    expect(await screen.findByText(/You aren't registered for this contest\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
  });

  it("shows the server message when registration fails", async () => {
    server(contest("Individual"), none, {
      "POST /api/contests/c-1/registration": () => json(400, { title: "The request violates a business rule.", detail: "Registration is not open for this contest." }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Register" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Registration is not open for this contest.");
  });
});

describe("teams", () => {
  it("creates a team and shows the leader's invitation code", async () => {
    const calls = server(contest("Team"), none, {
      "POST /api/contests/c-1/teams": () => json(200, teamParticipation({ ...leaderTeam, members: [leaderTeam.members[0]!] })),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    const form = await screen.findByRole("form", { name: "Create a team" });
    await user.type(within(form).getByLabelText("Team name"), "Null Pointers");
    await user.click(within(form).getByRole("button", { name: "Create team" }));

    expect(await screen.findByText("ABCD234XYZ")).toBeTruthy();
    expect(screen.getByText(/2 places left/)).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ name: "Null Pointers" });
  });

  it("joins a team with an invitation code and shows field errors", async () => {
    let attempt = 0;
    const calls = server(contest("Team"), none, {
      "POST /api/contests/c-1/teams/join": () =>
        ++attempt === 1
          ? json(400, { title: "One or more validation errors occurred.", errors: { InviteCode: ["Enter the invitation code."] } })
          : json(200, teamParticipation(memberTeam)),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    const form = await screen.findByRole("form", { name: "Join a team" });
    await user.click(within(form).getByRole("button", { name: "Join team" }));
    expect(await within(form).findByText("Enter the invitation code.")).toBeTruthy();

    await user.type(within(form).getByLabelText("Invitation code"), "abcd234xyz");
    await user.click(within(form).getByRole("button", { name: "Join team" }));

    expect(await screen.findByRole("heading", { name: "Null Pointers" })).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({ inviteCode: "abcd234xyz" });
  });

  it("gives the leader member management and disbanding", async () => {
    const calls = server(contest("Team"), teamParticipation(leaderTeam), {
      "DELETE /api/contests/c-1/team/members/u-2": () => json(200, teamParticipation({ ...leaderTeam, members: [leaderTeam.members[0]!] })),
      "DELETE /api/contests/c-1/team": () => json(200, none),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    const members = await screen.findByRole("list", { name: "Team members" });
    expect(within(members).getByText("(you)")).toBeTruthy();
    expect(within(members).getAllByRole("button", { name: "Make leader" })).toHaveLength(1);
    expect(screen.getByText("To leave the team, make another member the leader first.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Leave team…" })).toBeNull();

    await user.click(within(members).getByRole("button", { name: "Remove…" }));
    await user.click(within(members).getByRole("button", { name: "Remove member" }));
    await waitFor(() => expect(screen.queryByText("Bashir Ahmed")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Disband team…" }));
    await user.click(screen.getByRole("button", { name: "Disband team" }));

    expect(await screen.findByRole("form", { name: "Create a team" })).toBeTruthy();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      "/api/contests/c-1/team/members/u-2",
      "/api/contests/c-1/team",
    ]);
  });

  it("transfers leadership to a member", async () => {
    const calls = server(contest("Team"), teamParticipation(leaderTeam), {
      "POST /api/contests/c-1/team/leader": () => json(200, teamParticipation({ ...memberTeam })),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Make leader" }));

    expect(await screen.findByRole("button", { name: "Leave team…" })).toBeTruthy();
    expect(screen.queryByText("ABCD234XYZ")).toBeNull();
    expect(calls.find((call) => call.path.endsWith("/team/leader"))?.body).toEqual({ userId: "u-2" });
  });

  it("lets a member leave but hides the invitation code and leader actions", async () => {
    const calls = server(contest("Team"), teamParticipation(memberTeam), {
      "POST /api/contests/c-1/team/leave": () => json(200, none),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1");

    await screen.findByRole("list", { name: "Team members" });
    expect(screen.queryByText(/Invitation code/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Make leader" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Disband team…" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Leave team…" }));
    await user.click(screen.getByRole("button", { name: "Leave team" }));

    expect(await screen.findByRole("form", { name: "Join a team" })).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith("/team/leave"))).toBe(true);
  });

  it("locks the team once registration has closed", async () => {
    server(contest("Team", false), teamParticipation(leaderTeam));

    renderApp("/contests/c-1");

    expect(await screen.findByText("Team membership is locked because registration has closed.")).toBeTruthy();
    expect(screen.queryByText("ABCD234XYZ")).toBeNull();
    expect(screen.queryByRole("button", { name: "Disband team…" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove…" })).toBeNull();
  });
});

describe("organizer registrations", () => {
  it("lists teams with members, student IDs and the leader", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest("Team"), problemCount: 1 }),
      "GET /api/organizer/contests/c-1/problems": () => json(200, []),
      "GET /api/organizer/contests/c-1/registrations": () =>
        json(200, {
          individuals: [],
          teams: [
            {
              registrationId: "r-1",
              teamId: "t-1",
              name: "Null Pointers",
              registeredAt: "2030-01-02T03:00:00Z",
              members: [
                { fullName: "Anika Rahman", studentId: "221-15-001", isLeader: true },
                { fullName: "Bashir Ahmed", studentId: "221-15-002", isLeader: false },
              ],
            },
          ],
        }),
    });

    renderApp("/organizer/contests/c-1");

    const table = await screen.findByRole("table", { name: "Registered teams" });
    expect(within(table).getByText("Null Pointers")).toBeTruthy();
    expect(within(table).getByText("221-15-002")).toBeTruthy();
    expect(within(table).getAllByText("Leader")).toHaveLength(1);
    expect(screen.getByText("1 team")).toBeTruthy();
  });

  it("explains when nobody has registered", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest("Individual"), problemCount: 1 }),
      "GET /api/organizer/contests/c-1/problems": () => json(200, []),
      "GET /api/organizer/contests/c-1/registrations": () => json(200, { individuals: [], teams: [] }),
    });

    renderApp("/organizer/contests/c-1");

    expect(await screen.findByText("No students have registered yet.")).toBeTruthy();
  });
});
