import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import type { MyParticipation } from "../participation/participationApi";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";
import { historyRefreshMs } from "../submissions/SubmissionHistory";
import type { Submission } from "../submissions/submissionsApi";
import type { ContestProblem, ContestProblemSummary } from "./contestProblemsApi";

const contest = (phase: ContestPhase): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules: "",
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

const attempt: Submission = {
  id: "s-0",
  problemId: "p-1",
  problemLabel: "A",
  problemTitle: "Sum of Two",
  language: "cpp17",
  languageName: "C++17 (GCC)",
  submittedBy: "Anika Rahman",
  receivedAt: "2030-01-06T03:15:42Z",
  status: "Completed",
  verdict: "Accepted",
  executionTimeMs: 10,
  memoryKb: 1024,
  isPractice: false,
};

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
    server("Running", registered, {
      "GET /api/contests/c-1/submissions": () =>
        json(200, [
          { ...attempt, id: "s-1", problemId: "p-1", status: "Completed", verdict: "WrongAnswer" },
          { ...attempt, id: "s-2", problemId: "p-1", status: "Completed", verdict: "Accepted" },
          { ...attempt, id: "s-3", problemId: "p-2", status: "Completed", verdict: "WrongAnswer" },
          { ...attempt, id: "s-4", problemId: "p-2", status: "Pending", verdict: null },
          { ...attempt, id: "s-5", problemId: "p-2", status: "Cancelled", verdict: null },
        ]),
      "GET /api/contests/c-1/scoreboard": () =>
        json(200, {
          phase: "Running",
          startsAt: "2030-01-06T03:00:00Z",
          freezeAt: null,
          isPublicBoardFrozen: false,
          finalizedAt: null,
          problems: [
            { id: "p-1", label: "A", title: "Sum of Two" },
            { id: "p-2", label: "B", title: "Balloon Count" },
          ],
          rows: [
            { rank: 1, isDisqualified: false, displayName: "One", solvedCount: 1, totalPenalty: 30, isMine: false, problems: [{ problemId: "p-1", isSolved: true, penalizedAttempts: 1, solvedAtMinute: 10 }] },
            { rank: 2, isDisqualified: false, displayName: "Two", solvedCount: 0, totalPenalty: 0, isMine: false, problems: [{ problemId: "p-2", isSolved: false, penalizedAttempts: 2, solvedAtMinute: null }] },
          ],
        }),
    });
    const user = userEvent.setup();
    const router = renderApp("/contests/c-1/problems");

    const table = await screen.findByRole("table", { name: "Contest problems" });
    await within(table).findByText("1");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["ASum of Two2 s256 MB1 solved", "1 / 2", "Solved"],
      ["BBalloon Count1 s64 MB0 solved", "0 / 2", "2 tries"],
    ]);
    expect(screen.getByText(/You've solved/).textContent).toBe("You've solved 1 of 2");
    expect(screen.getByRole("timer").getAttribute("aria-label")).toMatch(/^Time remaining /);

    await user.click(within(table).getByRole("link", { name: /Sum of Two/ }));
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
    renderApp("/contests/c-1/problems");

    expect(await screen.findByText("No problems are available here yet.")).toBeTruthy();
  });
});

describe("contest problem page", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the statement, limits and numbered samples", async () => {
    server("Running", registered);
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByRole("heading", { level: 1, name: /Sum of Two$/ })).toBeTruthy();
    expect([...document.querySelectorAll("dt")].map((term) => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
      ["Time limit", "2 s"],
      ["Memory limit", "256 MB"],
      ["Input", "standard input"],
      ["Output", "standard output"],
    ]);
    expect(screen.getByRole("article", { name: "Statement" })).toBeTruthy();
    expect(screen.getByText(/Print a \+ b\./).textContent).toBe("Print a + b.\nUse 64-bit integers.");
    expect(screen.getByRole("heading", { name: "Samples" })).toBeTruthy();
    expect(screen.getAllByRole("figure").map((figure) => figure.querySelector("pre")?.textContent)).toEqual(["1 2", "3", "5 7", "12"]);
    expect(screen.getAllByRole("figure").map((figure) => figure.querySelector("figcaption")?.firstChild?.textContent)).toEqual(["Input 1", "Output 1", "Input 2", "Output 2"]);
    expect(screen.getByRole("button", { name: "Copy input 1" })).toBeTruthy();
    const tabs = within(screen.getByRole("navigation", { name: "Problems" })).getAllByRole("link");
    expect(tabs.map((tab) => tab.getAttribute("aria-current"))).toEqual(["page", null]);
    expect(tabs[1]!.getAttribute("href")).toBe("/contests/c-1/problems/p-2");
    expect(screen.getByRole("link", { name: "KYAU Monthly Contest 12" }).getAttribute("href")).toBe("/contests/c-1/problems");
  });

  it("counts the participant's solved problems in the problem tabs", async () => {
    server("Running", registered, {
      "GET /api/contests/c-1/problems": () => json(200, [...summaries, { id: "p-3", label: "C", title: "Grid Walk", timeLimitMs: 1000, memoryLimitKb: 65536 }]),
      "GET /api/contests/c-1/submissions": () =>
        json(200, [
          { ...attempt, id: "s-1", problemId: "p-1", status: "Completed", verdict: "WrongAnswer" },
          { ...attempt, id: "s-2", problemId: "p-2", status: "Completed", verdict: "Accepted" },
        ]),
    });
    renderApp("/contests/c-1/problems/p-1");

    const tabs = await screen.findByRole("navigation", { name: "Problems" });
    await within(tabs).findByRole("img", { name: "Solved" });
    expect(within(tabs).getByText(/of 3 solved/).textContent).toBe("1 of 3 solved");
  });

  it("updates the solved count when a submission is judged after moving to another problem", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let judged = false;
    const pending: Submission = { ...attempt, id: "s-9", status: "Pending", verdict: null, executionTimeMs: null, memoryKb: null };
    const accepted: Submission = { ...pending, status: "Completed", verdict: "Accepted" };
    server("Running", registered, {
      "GET /api/contests/c-1/problems/p-2": () => json(200, { ...summaries[1]!, statement: "Count.", samples: [] }),
      "GET /api/contests/c-1/submissions?problemId=p-2": () => json(200, []),
      "GET /api/contests/c-1/submissions": () => json(200, [judged ? accepted : pending]),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp("/contests/c-1/problems/p-1");

    const tabs = await screen.findByRole("navigation", { name: "Problems" });
    await within(tabs).findByRole("img", { name: "Tried, 1 try" });
    await user.click(within(tabs).getByRole("link", { name: /Balloon Count/ }));
    await screen.findByRole("heading", { level: 1, name: /Balloon Count$/ });

    judged = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(historyRefreshMs);
    });
    const nav = screen.getByRole("navigation", { name: "Problems" });
    expect(within(nav).getByText(/of 2 solved/).textContent).toBe("1 of 2 solved");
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
