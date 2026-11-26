import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import type { MyParticipation } from "../participation/participationApi";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";
import type { ContestProblem, ContestProblemSummary } from "./contestProblemsApi";

const contest = (phase: ContestPhase): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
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

const registered: MyParticipation = { kind: "Individual", registeredAt: "2030-01-02T03:00:00Z", team: null };
const none: MyParticipation = { kind: "None", registeredAt: null, team: null };

const summaries: ContestProblemSummary[] = [
  { id: "p-1", label: "A", title: "Sum of Two", timeLimitMs: 2000, memoryLimitKb: 262144 },
  { id: "p-2", label: "B", title: "Balloon Count", timeLimitMs: 1000, memoryLimitKb: 65536 },
];

const problem: ContestProblem = {
  ...summaries[0]!,
  statement: "Print a + b.\nUse 64-bit integers.",
  samples: [
    { position: 1, input: "1 2", expectedOutput: "3" },
    { position: 3, input: "5 7", expectedOutput: "12" },
  ],
};

function server(phase: ContestPhase, participation: MyParticipation, extra: Parameters<typeof installFakeServer>[0] = {}, me = () => json(200, student)) {
  return installFakeServer({
    "GET /api/auth/me": me,
    "GET /api/contests/c-1": () => json(200, contest(phase)),
    "GET /api/contests/c-1/participation": () => json(200, participation),
    "GET /api/contests/c-1/problems": () => json(200, summaries),
    "GET /api/contests/c-1/problems/p-1": () => json(200, problem),
    "GET /api/submission-languages": () => json(200, [{ id: "cpp17", name: "C++17 (GCC)" }]),
    "GET /api/contests/c-1/submissions?problemId=p-1": () => json(200, []),
    ...extra,
  });
}

describe("contest problems for participants", () => {
  it("lists problems for a registered participant once the contest is running", async () => {
    server("Running", registered);
    const user = userEvent.setup();
    const router = renderApp("/contests/c-1");

    const list = await screen.findByRole("list", { name: "Contest problems" });
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["ASum of Two2 s, 256 MB", "BBalloon Count1 s, 64 MB"]);

    await user.click(within(list).getByRole("link", { name: "Sum of Two" }));
    expect(router.state.location.pathname).toBe("/contests/c-1/problems/p-1");
  });

  it("keeps problems closed before the contest starts without asking the server", async () => {
    const calls = server("Published", registered);
    renderApp("/contests/c-1");

    expect(await screen.findByText(/^Problems appear here when the contest starts on/)).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith("/problems"))).toBe(false);
  });

  it("shows no problems to students who aren't registered", async () => {
    const calls = server("Running", none);
    renderApp("/contests/c-1");

    await screen.findByText(/You aren't registered for this contest/);
    expect(screen.queryByRole("heading", { name: "Problems" })).toBeNull();
    expect(calls.some((call) => call.path.endsWith("/problems"))).toBe(false);
  });

  it("shows an empty state when no problem is available", async () => {
    server("Ended", registered, { "GET /api/contests/c-1/problems": () => json(200, []) });
    renderApp("/contests/c-1");

    expect(await screen.findByText("No problems are available here yet.")).toBeTruthy();
  });
});

describe("contest problem page", () => {
  it("shows the statement, limits and numbered samples", async () => {
    server("Running", registered);
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByRole("heading", { level: 1, name: /Sum of Two$/ })).toBeTruthy();
    expect(screen.getByText("Limits: 2 s, 256 MB")).toBeTruthy();
    expect(screen.getByText(/Print a \+ b\./).textContent).toBe("Print a + b.\nUse 64-bit integers.");
    expect(screen.getByRole("heading", { name: "Samples" })).toBeTruthy();
    expect(screen.getAllByRole("figure").map((figure) => figure.textContent)).toEqual(["Input 11 2", "Output 13", "Input 25 7", "Output 212"]);
    expect(screen.getByRole("link", { name: "KYAU Monthly Contest 12" }).getAttribute("href")).toBe("/contests/c-1");
  });

  it("explains why the server refused access", async () => {
    server("Published", registered, {
      "GET /api/contests/c-1/problems/p-1": () => json(403, { status: 403, detail: "Problems open when the contest starts." }),
    });
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeTruthy();
    expect(screen.getByText("Problems open when the contest starts.")).toBeTruthy();
  });

  it("sends anonymous visitors to sign in", async () => {
    server("Running", registered, {}, unauthorized);
    const router = renderApp("/contests/c-1/problems/p-1");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/sign-in");
  });
});
