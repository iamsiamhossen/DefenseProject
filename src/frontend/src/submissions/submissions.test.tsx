import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestMode, ContestPhase } from "../contests/contestsApi";
import type { ContestProblem } from "../problems/contestProblemsApi";
import { installFakeServer, json, renderApp, student } from "../test/fakeServer";
import { historyRefreshMs } from "./SubmissionHistory";
import type { Submission, SubmissionLanguage } from "./submissionsApi";

const contest = (phase: ContestPhase = "Running", mode: ContestMode = "Individual"): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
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

const problem: ContestProblem = {
  id: "p-1",
  label: "A",
  title: "Sum of Two",
  timeLimitMs: 2000,
  memoryLimitKb: 262144,
  statement: "Print a + b.",
  samples: [],
};

const languages: SubmissionLanguage[] = [
  { id: "c", name: "C (GCC)" },
  { id: "cpp17", name: "C++17 (GCC)" },
  { id: "java", name: "Java" },
  { id: "python3", name: "Python 3" },
];

const submission = (overrides: Partial<Submission> = {}): Submission => ({
  id: "s-1",
  problemId: "p-1",
  problemLabel: "A",
  problemTitle: "Sum of Two",
  language: "python3",
  languageName: "Python 3",
  submittedBy: student.fullName,
  receivedAt: "2030-01-06T03:15:42Z",
  status: "Pending",
  verdict: null,
  executionTimeMs: null,
  memoryKb: null,
  ...overrides,
});

const problemHistory = "GET /api/contests/c-1/submissions?problemId=p-1";

function server(extra: Parameters<typeof installFakeServer>[0] = {}, details = contest()) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, student),
    "GET /api/contests/c-1": () => json(200, details),
    "GET /api/contests/c-1/problems/p-1": () => json(200, problem),
    "GET /api/submission-languages": () => json(200, languages),
    [problemHistory]: () => json(200, []),
    ...extra,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("submitting from the problem workspace", () => {
  it("submits the code in the chosen language and shows it in the history", async () => {
    let history: Submission[] = [];
    const calls = server({
      [problemHistory]: () => json(200, history),
      "POST /api/contests/c-1/problems/p-1/submissions": () => {
        history = [submission()];
        return json(201, history[0]);
      },
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    const languageSelect = await screen.findByLabelText("Language");
    expect((languageSelect as HTMLSelectElement).value).toBe("cpp17");
    await user.selectOptions(languageSelect, "python3");
    const editor = await screen.findByLabelText("Source code");
    expect(editor.dataset.language).toBe("python");
    await user.type(editor, "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("Submitted. It's waiting to be judged; its result appears below.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ language: "python3", sourceCode: "print(1)" });
    const table = await screen.findByRole("table", { name: "Submissions for this problem" });
    expect(within(table).getByText("In queue")).toBeTruthy();
    expect(within(table).getByText("Python 3")).toBeTruthy();
    expect(within(table).queryByRole("columnheader", { name: "Problem" })).toBeNull();
  });

  it("checks for empty and oversized code before sending anything", async () => {
    const calls = server();
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    const submit = await screen.findByRole("button", { name: "Submit" });
    await user.click(submit);
    expect(screen.getByText("Write your solution before submitting.")).toBeTruthy();

    fireEvent.change(await screen.findByLabelText("Source code"), { target: { value: "é".repeat(32_769) } });
    await user.click(submit);
    expect(screen.getByText("Source code must be at most 64 KB.")).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows field errors and the rate-limit message from the server", async () => {
    let attempt = 0;
    server({
      "POST /api/contests/c-1/problems/p-1/submissions": () =>
        ++attempt === 1
          ? json(400, { status: 400, errors: { Language: ["Choose a supported language."] } })
          : json(429, { status: 429, detail: "You can submit once every 10 seconds. Wait a moment and try again." }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.type(await screen.findByLabelText("Source code"), "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Choose a supported language.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("You can submit once every 10 seconds. Wait a moment and try again.")).toBeTruthy();
    expect(screen.queryByText("Choose a supported language.")).toBeNull();
  });

  it("closes submissions after the contest ends but keeps the history", async () => {
    server({ [problemHistory]: () => json(200, [submission({ status: "Completed", verdict: "Accepted", executionTimeMs: 31, memoryKb: 3072 })]) }, contest("Ended"));
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByText("The contest has ended, so submissions are closed.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    const row = within(await screen.findByRole("table")).getAllByRole("row")[1]!;
    expect(within(row).getByText("Accepted")).toBeTruthy();
    expect(within(row).getByText("31 ms, 3 MB")).toBeTruthy();
  });

  it("refreshes the history while a result is still awaited", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let history = [submission()];
    const calls = server({ [problemHistory]: () => json(200, history) });
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByText("In queue")).toBeTruthy();
    history = [submission({ status: "Completed", verdict: "WrongAnswer" })];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(historyRefreshMs);
    });
    expect(await screen.findByText("Wrong answer")).toBeTruthy();

    const requests = calls.filter((call) => call.path === "/api/contests/c-1/submissions?problemId=p-1").length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(historyRefreshMs * 2);
    });
    expect(calls.filter((call) => call.path === "/api/contests/c-1/submissions?problemId=p-1").length).toBe(requests);
  });
});

describe("submission history pages", () => {
  it("lists every team submission with its problem, submitter and result", async () => {
    server(
      {
        "GET /api/contests/c-1/submissions": () =>
          json(200, [
            submission({ id: "s-3", problemLabel: "B", problemTitle: "Balloon Count", submittedBy: "Bashir Ahmed", status: "Completed", verdict: "TimeLimitExceeded" }),
            submission({ id: "s-2", status: "Failed" }),
            submission({ id: "s-1", status: "Completed", verdict: "CompilationError", language: "cpp17", languageName: "C++17 (GCC)" }),
          ]),
      },
      contest("Running", "Team"),
    );
    renderApp("/contests/c-1/submissions");

    expect(await screen.findByRole("heading", { level: 1, name: "Your team's submissions" })).toBeTruthy();
    const rows = within(await screen.findByRole("table", { name: "Submissions" })).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").slice(1, 5).map((cell) => cell.textContent))).toEqual([
      ["Time limit exceeded", "BBalloon Count", "Python 3", "Bashir Ahmed"],
      ["Under review", "ASum of Two", "Python 3", student.fullName],
      ["Compilation error", "ASum of Two", "C++17 (GCC)", student.fullName],
    ]);
    expect(within(rows[0]!).getByRole("link").getAttribute("href")).toBe("/contests/c-1/submissions/s-3");
  });

  it("shows an empty state", async () => {
    server({ "GET /api/contests/c-1/submissions": () => json(200, []) });
    renderApp("/contests/c-1/submissions");

    expect(await screen.findByText("No submissions yet.")).toBeTruthy();
  });

  it("shows one submission with its source code", async () => {
    const source = "#include <cstdio>\nint main() { return 0; }";
    server({ "GET /api/contests/c-1/submissions/s-1": () => json(200, { submission: submission({ language: "cpp17", languageName: "C++17 (GCC)" }), sourceCode: source }) });
    renderApp("/contests/c-1/submissions/s-1");

    expect(await screen.findByRole("heading", { level: 1, name: "Submission" })).toBeTruthy();
    expect(screen.getByText("In queue")).toBeTruthy();
    expect(screen.getByText("C++17 (GCC)")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Sum of Two/ }).getAttribute("href")).toBe("/contests/c-1/problems/p-1");
    expect(document.querySelector("pre")?.textContent).toBe(source);
  });

  it("explains a missing submission", async () => {
    server();
    renderApp("/contests/c-1/submissions/s-404");

    expect(await screen.findByRole("heading", { name: "Submission not found" })).toBeTruthy();
  });
});
