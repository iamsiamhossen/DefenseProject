import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestMode, ContestPhase } from "../contests/contestsApi";
import type { ContestProblem } from "../problems/contestProblemsApi";
import { cleared, installFakeServer, json, renderApp, student } from "../test/fakeServer";
import { historyRefreshMs } from "./SubmissionHistory";
import { latestSubmissionRefreshMs } from "./SubmitPanel";
import type { Submission, SubmissionLanguage } from "./submissionsApi";

const contest = (phase: ContestPhase = "Running", mode: ContestMode = "Individual"): ContestDetails => ({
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
  isPractice: false,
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
    expect(screen.getByRole("note").textContent).toContain("leaving full screen, switching away from this window, and pasting code copied from outside the site are logged");
    await user.selectOptions(languageSelect, "python3");
    const editor = await screen.findByLabelText("Source code");
    expect(editor.dataset.language).toBe("python");
    await user.type(await cleared(user, editor), "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const latest = await screen.findByText("Your submission");
    expect(latest.closest("[role=status]")?.textContent).toContain("In queue");
    expect(calls.find((call) => call.path.endsWith("/submissions") && call.method === "POST")?.body).toEqual({ language: "python3", sourceCode: "print(1)" });
    const table = await screen.findByRole("table", { name: "Submissions for this problem" });
    expect(within(table).getByText("In queue")).toBeTruthy();
    expect(within(table).getByText("Python 3")).toBeTruthy();
    expect(within(table).queryByRole("columnheader", { name: "Problem" })).toBeNull();
  });

  it("starts with starter code that follows the language until it is edited", async () => {
    server();
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    const editor = (await screen.findByLabelText("Source code")) as HTMLTextAreaElement;
    expect(editor.value).toContain("#include <bits/stdc++.h>");
    expect(editor.value).toContain("int main()");

    const languageSelect = screen.getByLabelText("Language");
    await user.selectOptions(languageSelect, "java");
    expect(editor.value).toContain("public class Main");
    await user.selectOptions(languageSelect, "python3");
    expect(editor.value).toContain('if __name__ == "__main__":');

    await user.type(editor, "# mine");
    await user.selectOptions(languageSelect, "c");
    expect(editor.value).toContain("# mine");
  });

  it("keeps a draft per problem and language and restores it after a reload", async () => {
    server();
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    const languageSelect = await screen.findByLabelText("Language");
    await user.selectOptions(languageSelect, "python3");
    await user.type(await cleared(user, screen.getByLabelText("Source code")), "print(1)");
    await user.selectOptions(languageSelect, "c");
    await user.type(await cleared(user, screen.getByLabelText("Source code")), "int main(void);");
    await user.selectOptions(languageSelect, "python3");
    expect((screen.getByLabelText("Source code") as HTMLTextAreaElement).value).toBe("print(1)");

    cleanup();
    renderApp("/contests/c-1/problems/p-1");

    expect(((await screen.findByLabelText("Language")) as HTMLSelectElement).value).toBe("python3");
    expect((screen.getByLabelText("Source code") as HTMLTextAreaElement).value).toBe("print(1)");
    await user.selectOptions(screen.getByLabelText("Language"), "c");
    expect((screen.getByLabelText("Source code") as HTMLTextAreaElement).value).toBe("int main(void);");
    expect(Object.keys(localStorage).filter((key) => key.startsWith("kyau.codeDraft:")).sort()).toEqual([
      "kyau.codeDraft:c-1:p-1",
      "kyau.codeDraft:c-1:p-1:c",
      "kyau.codeDraft:c-1:p-1:python3",
    ]);
  });

  it("does not keep a draft that is empty or still the starter code", async () => {
    server();
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.selectOptions(await screen.findByLabelText("Language"), "java");
    await user.clear(screen.getByLabelText("Source code"));

    cleanup();
    renderApp("/contests/c-1/problems/p-1");

    expect(((await screen.findByLabelText("Language")) as HTMLSelectElement).value).toBe("java");
    expect((screen.getByLabelText("Source code") as HTMLTextAreaElement).value).toContain("public class Main");
    expect(localStorage.getItem("kyau.codeDraft:c-1:p-1:java")).toBeNull();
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
    expect(calls.some((call) => call.path.endsWith("/submissions") && call.method === "POST")).toBe(false);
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

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Choose a supported language.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("You can submit once every 10 seconds. Wait a moment and try again.")).toBeTruthy();
    expect(screen.queryByText("Choose a supported language.")).toBeNull();
  });

  it("runs the code on the samples only, without submitting it", async () => {
    const calls = server({
      "GET /api/contests/c-1/problems/p-1": () =>
        json(200, { ...problem, samples: [{ position: 1, input: "1 2", expectedOutput: "3" }, { position: 2, input: "5 7", expectedOutput: "12" }] }),
      "POST /api/contests/c-1/problems/p-1/runs": () =>
        json(200, {
          compilationError: false,
          compilerOutput: "",
          tests: [
            { number: 1, outcome: "Passed", input: "1 2", expectedOutput: "3", output: "3\n", errorOutput: "", timeMs: 4, memoryKb: 1536, truncated: false },
            { number: 2, outcome: "WrongAnswer", input: "5 7", expectedOutput: "12", output: "13\n", errorOutput: "debug\n", timeMs: 5, memoryKb: 2048, truncated: false },
          ],
        }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.selectOptions(await screen.findByLabelText("Language"), "python3");
    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(9)");
    expect(screen.queryByLabelText("Custom input")).toBeNull();
    expect(screen.getByText(/checks your code on the 2 samples above/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Run test cases" }));

    expect(await screen.findByText("1 of 2 samples passed")).toBeTruthy();
    const details = document.querySelectorAll("details");
    expect([...details].map((detail) => detail.open)).toEqual([false, true]);
    expect(within(details[1] as HTMLElement).getByRole("heading", { level: 5, name: "Your output" }).nextElementSibling?.textContent).toBe("13\n");
    expect(within(details[1] as HTMLElement).getByRole("heading", { level: 5, name: "Expected output" }).nextElementSibling?.textContent).toBe("12");
    expect(within(details[1] as HTMLElement).getByRole("heading", { level: 5, name: "Error output" }).nextElementSibling?.textContent).toBe("debug\n");
    expect(screen.getByText("5 ms, 2 MB")).toBeTruthy();
    expect(calls.find((call) => call.path.endsWith("/runs"))?.body).toEqual({ language: "python3", sourceCode: "print(9)" });
    expect(calls.some((call) => call.path.endsWith("/submissions") && call.method === "POST")).toBe(false);
  });

  it("shows compiler messages instead of test results when compilation fails", async () => {
    server({
      "GET /api/contests/c-1/problems/p-1": () =>
        json(200, { ...problem, samples: [{ position: 1, input: "1 2", expectedOutput: "3" }, { position: 2, input: "5 7", expectedOutput: "12" }] }),
      "POST /api/contests/c-1/problems/p-1/runs": () => json(200, { compilationError: true, compilerOutput: "main.cpp:1: error", tests: [] }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "int main(");
    await user.click(screen.getByRole("button", { name: "Run test cases" }));

    expect(await screen.findByText("Compilation error")).toBeTruthy();
    expect(screen.getByText("main.cpp:1: error")).toBeTruthy();
    expect(document.querySelector("details")).toBeNull();
  });

  it("checks the code before running and shows why the server refused a run", async () => {
    const calls = server({
      "GET /api/contests/c-1/problems/p-1": () =>
        json(200, { ...problem, samples: [{ position: 1, input: "1 2", expectedOutput: "3" }, { position: 2, input: "5 7", expectedOutput: "12" }] }),
      "POST /api/contests/c-1/problems/p-1/runs": () =>
        json(429, { status: 429, detail: "You can run code once every 5 seconds. Wait a moment and try again." }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Run test cases" }));
    expect(screen.getByText("Write some code before running it.")).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith("/runs"))).toBe(false);

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(1)");
    await user.click(screen.getByRole("button", { name: "Run test cases" }));
    expect(await screen.findByText("You can run code once every 5 seconds. Wait a moment and try again.")).toBeTruthy();
  });

  it("cannot run a problem that has no samples", async () => {
    server();
    renderApp("/contests/c-1/problems/p-1");

    const run = (await screen.findByRole("button", { name: "Run test cases" })) as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect(screen.getByText("This problem has no samples to run. Try your code on custom input, or submit to be judged.")).toBeTruthy();
  });

  it("runs the code once on custom input without submitting it", async () => {
    const calls = server({
      "POST /api/contests/c-1/problems/p-1/custom-runs": () =>
        json(200, { compilationError: false, compilerOutput: "", outcome: "Finished", output: "8\n", errorOutput: "debug\n", timeMs: 6, memoryKb: 1800, truncated: false }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.selectOptions(await screen.findByLabelText("Language"), "python3");
    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(8)");
    const toggle = screen.getByRole("button", { name: "Custom input" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await user.type(screen.getByLabelText("Custom input"), "4 4");
    await user.click(screen.getByRole("button", { name: "Run with this input" }));

    expect(await screen.findByText("Finished")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 5, name: "Output" }).nextElementSibling?.textContent).toBe("8\n");
    expect(screen.getByRole("heading", { level: 5, name: "Error output" }).nextElementSibling?.textContent).toBe("debug\n");
    expect(screen.getByText("6 ms, 1.8 MB")).toBeTruthy();
    expect(calls.find((call) => call.path.endsWith("/custom-runs"))?.body).toEqual({ language: "python3", sourceCode: "print(8)", input: "4 4" });
    expect(calls.some((call) => call.path.endsWith("/submissions") && call.method === "POST")).toBe(false);
  });

  it("shows compiler messages and limit outcomes for a custom input run", async () => {
    let compiled = false;
    server({
      "POST /api/contests/c-1/problems/p-1/custom-runs": () => {
        const result = compiled
          ? { compilationError: false, compilerOutput: "", outcome: "TimeLimitExceeded", output: "", errorOutput: "", timeMs: 2010, memoryKb: 1024, truncated: false }
          : { compilationError: true, compilerOutput: "main.cpp:1: error", outcome: null, output: "", errorOutput: "", timeMs: null, memoryKb: null, truncated: false };
        compiled = true;
        return json(200, result);
      },
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "int main(");
    await user.click(screen.getByRole("button", { name: "Custom input" }));
    await user.click(screen.getByRole("button", { name: "Run with this input" }));
    expect(await screen.findByText("Compilation error")).toBeTruthy();
    expect(screen.getByText("main.cpp:1: error")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Run with this input" }));
    expect(await screen.findByText("Time limit exceeded")).toBeTruthy();
    expect(screen.getByText("(no output)")).toBeTruthy();
  });

  it("checks custom input size before running and shows server errors", async () => {
    const calls = server({
      "POST /api/contests/c-1/problems/p-1/custom-runs": () =>
        json(429, { status: 429, detail: "You can run code once every 5 seconds. Wait a moment and try again." }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(1)");
    await user.click(screen.getByRole("button", { name: "Custom input" }));
    fireEvent.change(screen.getByLabelText("Custom input"), { target: { value: "1".repeat(65_537) } });
    await user.click(screen.getByRole("button", { name: "Run with this input" }));
    expect(screen.getByText("Input must be at most 64 KB.")).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith("/custom-runs"))).toBe(false);

    fireEvent.change(screen.getByLabelText("Custom input"), { target: { value: "1 2" } });
    await user.click(screen.getByRole("button", { name: "Run with this input" }));
    expect(await screen.findByText("You can run code once every 5 seconds. Wait a moment and try again.")).toBeTruthy();
    expect(screen.queryByText("Input must be at most 64 KB.")).toBeNull();
  });

  it("closes submissions after the contest ends but keeps the history", async () => {
    server({ [problemHistory]: () => json(200, [submission({ status: "Completed", verdict: "Accepted", executionTimeMs: 31, memoryKb: 3072 })]) }, contest("Ended"));
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByText(/^The contest has ended, so submissions are closed./)).toBeTruthy();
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

describe("practice after the final standings", () => {
  it("lets a student practise a finalized contest's problem and marks practice submissions", async () => {
    let history: Submission[] = [];
    server(
      {
        [problemHistory]: () => json(200, history),
        "POST /api/contests/c-1/problems/p-1/submissions": () => {
          history = [submission({ isPractice: true })];
          return json(201, history[0]);
        },
      },
      contest("Finalized"),
    );
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByRole("heading", { level: 2, name: "Submit a solution" })).toBeTruthy();
    expect(await screen.findByText("The contest is over, so new submissions are judged but never change the final standings.")).toBeTruthy();
    expect(screen.queryByText(/are logged for the organizers/)).toBeNull();
    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("Your submission")).toBeTruthy();
    const table = await screen.findByRole("table", { name: "Submissions for this problem" });
    expect(within(table).getByText("After the contest")).toBeTruthy();
    expect(within(screen.getByRole("main")).queryByText(/Gym/)).toBeNull();
  });

  it("explains that practice opens after the final standings", async () => {
    server({}, contest("Ended"));
    renderApp("/contests/c-1/problems/p-1");

    expect(await screen.findByText("The contest has ended, so submissions are closed. They reopen once the final standings are published.")).toBeTruthy();
  });

  it("opens a finalized contest's problems to students who did not take part", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/contests/c-1": () => json(200, contest("Finalized")),
      "GET /api/contests/c-1/participation": () => json(200, { kind: "None", registeredAt: null, team: null }),
      "GET /api/contests/c-1/problems": () => json(200, [{ id: "p-1", label: "A", title: "Sum of Two", timeLimitMs: 2000, memoryLimitKb: 262144 }]),
    });
    renderApp("/contests/c-1/problems");

    expect(await screen.findByRole("link", { name: /Sum of Two/ })).toBeTruthy();
    expect(screen.getByText(/so you can still solve these problems/)).toBeTruthy();
  });
});

describe("submission history pages", () => {
  it("hides the source code of a submission while the contest is running", async () => {
    server({ "GET /api/contests/c-1/submissions/s-1": () => json(200, { submission: submission({ status: "Completed", verdict: "Accepted" }), sourceCode: null }) });
    renderApp("/contests/c-1/submissions/s-1");

    expect(await screen.findByText("Source code stays hidden while the contest is running. You can view it again once the contest ends.")).toBeTruthy();
    expect(screen.getByText("Accepted")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy source code" })).toBeNull();
    expect(document.querySelector("pre")).toBeNull();
  });

  it("follows the latest submission until it is judged", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let judged = false;
    server({
      "POST /api/contests/c-1/problems/p-1/submissions": () => json(201, submission({ id: "s-9" })),
      "GET /api/contests/c-1/submissions/s-9": () =>
        json(200, {
          submission: judged ? submission({ id: "s-9", status: "Completed", verdict: "Accepted", executionTimeMs: 31, memoryKb: 3072 }) : submission({ id: "s-9" }),
          sourceCode: "print(1)",
        }),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp("/contests/c-1/problems/p-1");

    await user.type(await cleared(user, await screen.findByLabelText("Source code")), "print(1)");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    const status = (await screen.findByText("Your submission")).closest("[role=status]")!;
    expect(status.textContent).toContain("In queue");

    judged = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(latestSubmissionRefreshMs);
    });
    expect(status.textContent).toContain("Accepted");
    expect(status.textContent).toContain("31 ms, 3 MB");
    expect(within(status as HTMLElement).getByRole("link", { name: "Details" }).getAttribute("href")).toBe("/contests/c-1/submissions/s-9");
  });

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

  it("shows participants only the verdict, never the failed test", async () => {
    server({
      "GET /api/contests/c-1/submissions": () => json(200, [{ ...submission({ status: "Completed", verdict: "WrongAnswer" }), failedTestNumber: 3 }]),
    });
    renderApp("/contests/c-1/submissions");

    const table = await screen.findByRole("table", { name: "Submissions" });
    expect(await within(table).findByText("Wrong answer")).toBeTruthy();
    expect(screen.queryByText(/on test/)).toBeNull();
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
