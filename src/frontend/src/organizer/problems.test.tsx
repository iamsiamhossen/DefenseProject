import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import type { ProblemDetail, ProblemSummary } from "../problems/problemsApi";
import { cleared, installFakeServer, json, organizer, renderApp } from "../test/fakeServer";
import { practiceLibraryId } from "../practice/practiceApi";
import { practiceRedirect } from "./problemOwner";
import { nextFreeLabel } from "./CopyGymProblemPage";
import { statementWarnings } from "./ProblemFormPage";
import { formatLimits, judgedTestNumber } from "../problems/problemsApi";

const contest = (phase: ContestPhase): ContestDetails => ({
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "",
  rules: "",
  mode: "Team",
  phase,
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: null,
  isRegistrationOpen: false,
});

const internalProblem: ProblemDetail = {
  id: "p-1",
  contestId: "c-1",
  label: "A",
  title: "Sum of Two",
  type: "Internal",
  statement: "Read two integers.\nPrint their sum.",
  timeLimitMs: 2000,
  memoryLimitKb: 262144,
  externalProblemId: null,
  externalProblemUrl: null,
  difficulty: null,
  tags: [],
  outputChecking: { caseSensitive: false, spaceChangeSensitive: false, floatAbsoluteTolerance: null, floatRelativeTolerance: null },
  testCases: [
    { position: 1, isSample: true, inputPreview: "1 2", inputLength: 3, outputPreview: "3", outputLength: 1 },
    { position: 2, isSample: false, inputPreview: "x".repeat(300), inputLength: 5000, outputPreview: "y", outputLength: 1 },
  ],
};

const tophProblem: ProblemDetail = {
  ...internalProblem,
  id: "p-2",
  label: "B",
  title: "Add Them Up",
  type: "Toph",
  statement: null,
  timeLimitMs: null,
  memoryLimitKb: null,
  externalProblemId: "add-them-up",
  externalProblemUrl: "https://toph.co/p/add-them-up",
  difficulty: null,
  tags: [],
  outputChecking: null,
  testCases: [],
};

const summaries: ProblemSummary[] = [
  { id: "p-1", label: "A", title: "Sum of Two", type: "Internal", timeLimitMs: 2000, memoryLimitKb: 262144, sampleCount: 1, hiddenCount: 1 },
  { id: "p-2", label: "B", title: "Add Them Up", type: "Toph", timeLimitMs: null, memoryLimitKb: null, sampleCount: 0, hiddenCount: 0 },
];

function server(phase: ContestPhase, extra: Parameters<typeof installFakeServer>[0] = {}) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/contests/c-1": () => json(200, { contest: contest(phase), problemCount: 2 }),
    "GET /api/organizer/contests/c-1/problems": () => json(200, summaries),
    "GET /api/organizer/contests/c-1/problems/p-1": () => json(200, internalProblem),
    "GET /api/organizer/contests/c-1/problems/p-2": () => json(200, tophProblem),
    "GET /api/submission-languages": () => json(200, [{ id: "cpp17", name: "C++17 (GCC)" }, { id: "python3", name: "Python 3" }]),
    ...extra,
  });
}

describe("contest problems list", () => {
  it("lists problems with their type, limits and test case counts", async () => {
    server("Draft");

    renderApp("/organizer/contests/c-1");

    const table = await screen.findByRole("table", { name: "Contest problems" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]!).getByRole("link", { name: "Sum of Two" }).getAttribute("href")).toBe("/organizer/contests/c-1/problems/p-1");
    expect(within(rows[1]!).getByText("1 sample, 1 hidden")).toBeTruthy();
    expect(within(rows[2]!).getByText("Toph reference")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add internal problem" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add Toph problem" })).toBeTruthy();
  });

  it("does not offer changes once the contest is running", async () => {
    server("Running");

    renderApp("/organizer/contests/c-1");

    await screen.findByRole("table", { name: "Contest problems" });
    expect(screen.queryByRole("link", { name: "Add internal problem" })).toBeNull();
  });
});

describe("problem forms", () => {
  it("creates an internal problem for a draft and converts memory to KB", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/internal": () => json(201, internalProblem),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests/c-1/problems/new/internal");

    await user.type(await screen.findByLabelText("Label"), "A");
    await user.type(screen.getByLabelText("Title"), "Sum of Two");
    await user.type(screen.getByLabelText(/^Legend/), "Print a + b.");
    await user.type(screen.getByLabelText(/^Input format/), "Two integers a and b.");
    await user.type(screen.getByLabelText(/^Output format/), "Their sum.");
    await user.clear(screen.getByLabelText("Time limit (ms)"));
    await user.type(screen.getByLabelText("Time limit (ms)"), "2000");
    await user.clear(screen.getByLabelText("Memory limit (MB)"));
    await user.type(screen.getByLabelText("Memory limit (MB)"), "64");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/organizer/contests/c-1/problems/p-1"));
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      label: "A",
      title: "Sum of Two",
      statement: "Print a + b.\n\n## Input\nTwo integers a and b.\n\n## Output\nTheir sum.",
      timeLimitMs: 2000,
      memoryLimitKb: 65536,
      outputChecking: { caseSensitive: false, spaceChangeSensitive: false, floatAbsoluteTolerance: null, floatRelativeTolerance: null },
      testCases: [],
    });
  });

  it("sends the output checking settings the organizer chose", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/internal": () => json(201, internalProblem),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/internal");

    await user.type(await screen.findByLabelText("Label"), "A");
    await user.type(screen.getByLabelText("Title"), "Area");
    await user.type(screen.getByLabelText(/^Legend/), "Print the area.");
    await user.click(screen.getByLabelText("Case-sensitive"));
    await user.click(screen.getByLabelText(/^Whitespace-sensitive/));
    await user.type(screen.getByLabelText(/^Absolute float tolerance/), "1e-6");
    await user.type(screen.getByLabelText(/^Relative float tolerance/), " 0.0001 ");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(calls.find((call) => call.method === "POST")).toBeTruthy());
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      outputChecking: { caseSensitive: true, spaceChangeSensitive: true, floatAbsoluteTolerance: 1e-6, floatRelativeTolerance: 0.0001 },
    });
  });

  it.each(["-1", "abc", "Infinity"])("rejects the tolerance %s before sending", async (tolerance) => {
    const calls = server("Draft");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/internal");

    await user.type(await screen.findByLabelText("Label"), "A");
    await user.type(screen.getByLabelText("Title"), "Area");
    await user.type(screen.getByLabelText(/^Legend/), "Print the area.");
    await user.type(screen.getByLabelText(/^Relative float tolerance/), tolerance);
    await user.click(screen.getByRole("button", { name: "Add problem" }));

    expect(await screen.findByText("Use zero or a positive number, for example 1e-6.")).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows the server's tolerance error next to the field", async () => {
    server("Draft", {
      "POST /api/organizer/contests/c-1/problems/internal": () =>
        json(400, { title: "Invalid", errors: { "OutputChecking.FloatAbsoluteTolerance": ["Use zero or a positive number."] } }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/internal");

    await user.type(await screen.findByLabelText("Label"), "A");
    await user.type(screen.getByLabelText("Title"), "Area");
    await user.type(screen.getByLabelText(/^Legend/), "Print the area.");
    await user.type(screen.getByLabelText(/^Absolute float tolerance/), "0.5");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    expect(await screen.findByText("Use zero or a positive number.")).toBeTruthy();
  });

  it("builds the statement from its sections and previews it live", async () => {
    server("Draft");
    renderApp("/organizer/contests/c-1/problems/new/internal");

    fireEvent.change(await screen.findByLabelText(/^Legend/), { target: { value: "Given $n$, print $n^2$." } });
    const preview = screen.getByRole("region", { name: "Statement preview" });
    expect(preview.querySelector(".katex")).toBeTruthy();
    expect(screen.getByText(/Add an input and an output format/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^Input format/), { target: { value: "One integer $n$." } });
    fireEvent.change(screen.getByLabelText(/^Output format/), { target: { value: "Print $n^2$." } });
    fireEvent.change(screen.getByLabelText(/^Constraints/), { target: { value: "- $1 \\le n \\le 10^4$" } });
    expect(within(preview).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Input", "Output", "Constraints"]);
    expect(screen.queryByText(/Add an input and an output format/)).toBeNull();
    expect(screen.getByText(/\/ 50,000 characters/)).toBeTruthy();
  });

  it("splits an existing statement into its sections when editing", async () => {
    server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () =>
        json(200, { ...internalProblem, statement: "Story here.\n\n## Input\nTwo numbers.\n\n## Output\nThe sum.\n\n## Note\nUse 64-bit." }),
    });
    renderApp("/organizer/contests/c-1/problems/p-1/edit");

    expect(((await screen.findByLabelText(/^Legend/)) as HTMLTextAreaElement).value).toBe("Story here.");
    expect((screen.getByLabelText(/^Input format/) as HTMLTextAreaElement).value).toBe("Two numbers.");
    expect((screen.getByLabelText(/^Output format/) as HTMLTextAreaElement).value).toBe("The sum.");
    expect((screen.getByLabelText(/^Constraints/) as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText(/^Note/) as HTMLTextAreaElement).value).toBe("Use 64-bit.");
  });

  it.each([
    ["adding", "/organizer/contests/c-1/problems/new/internal", "Add problem", "/organizer/contests/c-1", ["Contests", "KYAU Monthly Contest 12"]],
    ["editing", "/organizer/contests/c-1/problems/p-1/edit", "Save changes", "/organizer/contests/c-1/problems/p-1", ["Contests", "KYAU Monthly Contest 12", "Sum of Two"]],
  ])("leads back to the contest, marks optional parts and keeps one action bar when %s", async (_mode, path, save, cancelTo, trail) => {
    server("Draft");
    renderApp(path);

    const breadcrumb = await screen.findByRole("navigation", { name: "Breadcrumb" });
    const links = within(breadcrumb).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(trail);
    expect(links[0]!.getAttribute("href")).toBe("/organizer/contests");
    expect(links[1]!.getAttribute("href")).toBe("/organizer/contests/c-1");
    expect(within(breadcrumb).queryByText("Gym")).toBeNull();

    expect(screen.getAllByText("Optional").map((tag) => tag.closest("label")?.textContent)).toEqual(["ConstraintsOptional", "NoteOptional", "Absolute float toleranceOptional", "Relative float toleranceOptional"]);
    expect(screen.getByLabelText(/^Legend/).closest("div")?.textContent).not.toContain("Optional");

    expect(screen.getAllByRole("button", { name: save })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Cancel" }).map((link) => link.getAttribute("href"))).toEqual([cancelTo]);
  });

  it("requires a first hidden test case when the contest is published", async () => {
    const calls = server("Published", {
      "POST /api/organizer/contests/c-1/problems/internal": () =>
        json(400, { title: "One or more validation errors occurred.", errors: { "TestCases[0].ExpectedOutput": ["Provide the expected output."] } }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/internal");

    expect(await screen.findByText(/must start with a hidden test case/)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Add one now/ })).toBeNull();
    await user.type(screen.getByLabelText("Input"), "1 2");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    expect(await screen.findByText("Provide the expected output.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ testCases: [{ input: "1 2", expectedOutput: "", isSample: false }] });
  });

  it("creates a Toph problem reference", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/toph": () => json(201, tophProblem),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/toph");

    await user.type(await screen.findByLabelText("Label"), "B");
    await user.type(screen.getByLabelText("Title"), "Add Them Up");
    await user.type(screen.getByLabelText("Toph problem ID"), "add-them-up");
    await user.type(screen.getByLabelText("Toph problem URL"), "https://toph.co/p/add-them-up");
    await user.click(screen.getByRole("button", { name: "Add problem" }));

    expect(await screen.findByText("Toph reference")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      label: "B",
      title: "Add Them Up",
      externalProblemId: "add-them-up",
      externalProblemUrl: "https://toph.co/p/add-them-up",
    });
  });

  it("prefills the edit form and saves with PUT", async () => {
    const checking = { caseSensitive: true, spaceChangeSensitive: false, floatAbsoluteTolerance: null, floatRelativeTolerance: 1e-9 };
    const calls = server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () => json(200, { ...internalProblem, outputChecking: checking }),
      "PUT /api/organizer/contests/c-1/problems/p-1/internal": () => json(200, { ...internalProblem, title: "Renamed" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1/edit");

    const title = await screen.findByLabelText("Title");
    expect((screen.getByLabelText("Memory limit (MB)") as HTMLInputElement).value).toBe("256");
    expect((screen.getByLabelText("Case-sensitive") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/^Relative float tolerance/) as HTMLInputElement).value).toBe("1e-9");
    expect(screen.queryByText("First hidden test case")).toBeNull();
    await user.clear(title);
    await user.type(title, "Renamed");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    expect(await screen.findByText("Problem saved.")).toBeTruthy();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      label: "A",
      title: "Renamed",
      statement: internalProblem.statement,
      timeLimitMs: 2000,
      memoryLimitKb: 262144,
      outputChecking: checking,
    });
  });
});

describe("practice details", () => {
  it("is not offered for contest problems, which reach the Gym only as copies", async () => {
    server("Running");
    renderApp("/organizer/contests/c-1/problems/p-1");

    await screen.findByRole("heading", { level: 1, name: /Sum of Two/ });
    expect(screen.queryByRole("region", { name: "Gym details" })).toBeNull();
  });

  it("is not offered for Toph references", async () => {
    server("Draft");
    renderApp("/organizer/contests/c-1/problems/p-2");

    await screen.findByText("Toph reference");
    expect(screen.queryByRole("region", { name: "Gym details" })).toBeNull();
  });
});

describe("problem page", () => {
  it("shows custom output checking settings", async () => {
    server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () =>
        json(200, { ...internalProblem, outputChecking: { caseSensitive: true, spaceChangeSensitive: true, floatAbsoluteTolerance: 1e-6, floatRelativeTolerance: 0.0001 } }),
    });

    renderApp("/organizer/contests/c-1/problems/p-1");

    expect(await screen.findByText("Case-sensitive, exact whitespace, absolute tolerance 0.000001, relative tolerance 0.0001")).toBeTruthy();
  });

  it("shows the statement, limits and separated sample and hidden test cases", async () => {
    server("Draft");

    renderApp("/organizer/contests/c-1/problems/p-1");

    expect(await screen.findByRole("heading", { name: /Sum of Two/ })).toBeTruthy();
    expect(screen.getByText("2 s, 256 MB")).toBeTruthy();
    expect(screen.getByText("Ignores case, any whitespace")).toBeTruthy();
    expect(screen.getByText(/Read two integers\./).textContent).toBe("Read two integers.\nPrint their sum.");
    const samples = screen.getByRole("region", { name: "Samples" });
    const hidden = screen.getByRole("region", { name: "Hidden test cases" });
    expect(within(samples).getByText("Sample 1")).toBeTruthy();
    expect(within(hidden).getByText("Hidden test 1")).toBeTruthy();
    expect(within(samples).getByText("Test 1")).toBeTruthy();
    expect(within(hidden).getByText("Test 2")).toBeTruthy();
    expect(within(hidden).getByText(/first 300 of 5,000 characters/)).toBeTruthy();
  });

  it("tests a solution on every test case and labels samples and hidden tests", async () => {
    const calls = server("Running", {
      "POST /api/organizer/contests/c-1/problems/p-1/runs": () =>
        json(200, {
          compilationError: false,
          compilerOutput: "",
          tests: [
            { number: 1, outcome: "Passed", input: "1 2", expectedOutput: "3", output: "3\n", errorOutput: "", timeMs: 4, memoryKb: 1536, truncated: false },
            { number: 2, outcome: "TimeLimitExceeded", input: "x", expectedOutput: "y", output: "", errorOutput: "", timeMs: 2001, memoryKb: 2048, truncated: true },
          ],
        }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const section = await screen.findByRole("region", { name: "Test a solution" });
    await user.selectOptions(await within(section).findByLabelText("Language"), "python3");
    await user.type(await cleared(user, await within(section).findByLabelText("Solution source code")), "print(3)");
    expect(within(section).getByText(/Runs on all 2 test cases/)).toBeTruthy();
    await user.click(within(section).getByRole("button", { name: "Run all test cases" }));

    expect(await within(section).findByText("1 of 2 tests passed")).toBeTruthy();
    expect(within(section).getByText("Sample 1 · test 1")).toBeTruthy();
    expect(within(section).getByText("Hidden test 1 · test 2")).toBeTruthy();
    expect(within(section).getByText("Long text was cut to the first 64 KB.")).toBeTruthy();
    expect(calls.find((call) => call.path.endsWith("/runs"))?.body).toEqual({ language: "python3", sourceCode: "print(3)" });
  });

  it("can't test a solution before the problem has test cases", async () => {
    server("Draft", { "GET /api/organizer/contests/c-1/problems/p-1": () => json(200, { ...internalProblem, testCases: [] }) });
    renderApp("/organizer/contests/c-1/problems/p-1");

    const section = await screen.findByRole("region", { name: "Test a solution" });
    expect((await within(section).findByRole("button", { name: "Run all test cases" })).hasAttribute("disabled")).toBe(true);
    expect(within(section).getByText("Add test cases before testing a solution.")).toBeTruthy();
  });

  it("adds a sample with the sample flag", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/p-1/test-cases": () => json(201, { position: 3, isSample: true, input: "4 5", expectedOutput: "9" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Add sample" }));
    const form = screen.getByRole("form", { name: "New sample" });
    await user.type(within(form).getByLabelText("Input"), "4 5");
    await user.type(within(form).getByLabelText("Expected output"), "9");
    await user.click(within(form).getByRole("button", { name: "Add sample" }));

    await waitFor(() => expect(calls.filter((call) => call.path.endsWith("/problems/p-1")).length).toBe(2));
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ input: "4 5", expectedOutput: "9", isSample: true });
  });

  it("loads a hidden test case's input and output from files", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/p-1/test-cases": () => json(201, { position: 3, isSample: false, input: "7 8", expectedOutput: "15" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Add hidden test case" }));
    const form = screen.getByRole("form", { name: "New hidden test case" });
    await user.upload(within(form).getByLabelText("Load input from file", { selector: "input" }), new File(["7 8\n"], "05.in", { type: "text/plain" }));
    await user.upload(within(form).getByLabelText("Load output from file", { selector: "input" }), new File(["15\n"], "05.out", { type: "text/plain" }));
    await waitFor(() => expect((within(form).getByLabelText("Input", { selector: "textarea" }) as HTMLTextAreaElement).value).toBe("7 8\n"));
    expect((within(form).getByLabelText("Expected output", { selector: "textarea" }) as HTMLTextAreaElement).value).toBe("15\n");
    await user.click(within(form).getByRole("button", { name: "Add hidden test case" }));

    await waitFor(() => expect(calls.find((call) => call.method === "POST")?.body).toEqual({ input: "7 8\n", expectedOutput: "15\n", isSample: false }));
  });

  it("uploads paired hidden test files in order after a review", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/p-1/test-cases": () => json(201, { position: 9, isSample: false, input: "", expectedOutput: "" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const hidden = await screen.findByRole("region", { name: "Hidden test cases" });
    await user.click(within(hidden).getByRole("button", { name: "Upload test files" }));
    const panel = within(hidden).getByRole("region", { name: "Upload hidden test files" });
    await user.upload(within(panel).getByLabelText("Choose files or a ZIP", { selector: "input" }), [
      new File(["2 2\n"], "2.in", { type: "text/plain" }),
      new File(["1 1\n"], "1.in", { type: "text/plain" }),
      new File(["2\n"], "1.ans", { type: "text/plain" }),
      new File(["4\n"], "2.out", { type: "text/plain" }),
      new File(["9\n"], "3.in", { type: "text/plain" }),
    ]);

    expect(await within(panel).findByText("2 test cases ready")).toBeTruthy();
    expect(within(panel).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["1", "2"]);
    expect(within(panel).getByText(/Not used/).textContent).toContain("3.in");
    await user.click(within(panel).getByRole("button", { name: "Upload 2 hidden test cases" }));

    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(2));
    expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
      { input: "1 1\n", expectedOutput: "2\n", isSample: false },
      { input: "2 2\n", expectedOutput: "4\n", isSample: false },
    ]);
  });

  it("pairs separately chosen inputs and outputs in order and requires equal counts", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/p-1/test-cases": () => json(201, { position: 9, isSample: false, input: "", expectedOutput: "" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const hidden = await screen.findByRole("region", { name: "Hidden test cases" });
    await user.click(within(hidden).getByRole("button", { name: "Upload test files" }));
    const panel = within(hidden).getByRole("region", { name: "Upload hidden test files" });
    await user.click(within(panel).getByRole("button", { name: "Inputs and outputs separately" }));
    await user.upload(within(panel).getByLabelText("Choose input files", { selector: "input" }), [
      new File(["b\n"], "case-b.txt", { type: "text/plain" }),
      new File(["a\n"], "case-a.txt", { type: "text/plain" }),
    ]);
    await user.upload(within(panel).getByLabelText("Choose output files", { selector: "input" }), [new File(["A\n"], "answer-x.txt", { type: "text/plain" })]);

    expect(await within(panel).findByText(/2 input files but 1 output file/)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Upload 1 hidden test case" })).toHaveProperty("disabled", true);

    await user.upload(within(panel).getByLabelText("Choose output files", { selector: "input" }), [
      new File(["B\n"], "answer-y.txt", { type: "text/plain" }),
      new File(["A\n"], "answer-x.txt", { type: "text/plain" }),
    ]);
    await user.click(await within(panel).findByRole("button", { name: "Upload 2 hidden test cases" }));

    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(2));
    expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([
      { input: "a\n", expectedOutput: "A\n", isSample: false },
      { input: "b\n", expectedOutput: "B\n", isSample: false },
    ]);
  });

  it("blocks hidden test files over 1 MB before uploading", async () => {
    const calls = server("Draft");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const hidden = await screen.findByRole("region", { name: "Hidden test cases" });
    await user.click(within(hidden).getByRole("button", { name: "Upload test files" }));
    const panel = within(hidden).getByRole("region", { name: "Upload hidden test files" });
    await user.upload(within(panel).getByLabelText("Choose files or a ZIP", { selector: "input" }), [
      new File(["x".repeat(1_048_577)], "big.in", { type: "text/plain" }),
      new File(["1"], "big.out", { type: "text/plain" }),
    ]);

    expect(await within(panel).findByText(/1 test is over 1 MB/)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Upload 1 hidden test case" })).toHaveProperty("disabled", true);
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows large loaded test data as a summary instead of a slow text box", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/p-1/test-cases": () => json(201, { position: 9, isSample: false, input: "", expectedOutput: "" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Add hidden test case" }));
    const form = screen.getByRole("form", { name: "New hidden test case" });
    const big = "7\n".repeat(60_000);
    await user.upload(within(form).getByLabelText("Load input from file", { selector: "input" }), new File([big], "big.in", { type: "text/plain" }));

    const card = await within(form).findByRole("group", { name: "Input" });
    expect(within(card).getByText("big.in")).toBeTruthy();
    expect(within(card).getByText(/117\.2 KB, 60,000 lines/)).toBeTruthy();
    expect(within(form).queryByLabelText("Input", { selector: "textarea" })).toBeNull();

    await user.type(within(form).getByLabelText("Expected output", { selector: "textarea" }), "ok");
    await user.click(within(form).getByRole("button", { name: "Add hidden test case" }));
    await waitFor(() => expect(calls.find((call) => call.method === "POST")?.body).toEqual({ input: big, expectedOutput: "ok", isSample: false }));
  });

  it("limits sample fields to 10,000 characters", async () => {
    server("Draft");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Add sample" }));
    const form = screen.getByRole("form", { name: "New sample" });

    expect(within(form).getByLabelText("Input").getAttribute("maxlength")).toBe("10000");
    expect(within(form).getByLabelText("Expected output").getAttribute("maxlength")).toBe("10000");
  });

  it("stops hidden data over 1 MB, measured in UTF-8 bytes, before sending", async () => {
    const calls = server("Draft");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    await user.click(await screen.findByRole("button", { name: "Add hidden test case" }));
    const form = screen.getByRole("form", { name: "New hidden test case" });
    const twoByteText = "é".repeat(524_289);
    expect(twoByteText.length).toBeLessThan(1_048_576);
    fireEvent.change(within(form).getByLabelText("Input"), { target: { value: twoByteText } });
    expect(within(form).getByLabelText("Input").getAttribute("maxlength")).toBeNull();
    await user.click(within(form).getByRole("button", { name: "Add hidden test case" }));

    expect(await within(form).findByText("Hidden test data can be at most 1 MB.")).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("loads the full test case before editing it", async () => {
    const calls = server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1/test-cases/2": () => json(200, { position: 2, isSample: false, input: "x".repeat(5000), expectedOutput: "y" }),
      "PUT /api/organizer/contests/c-1/problems/p-1/test-cases/2": () => json(200, { position: 2, isSample: false, input: "z", expectedOutput: "y" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const hidden = await screen.findByRole("region", { name: "Hidden test cases" });
    await user.click(within(hidden).getByRole("button", { name: "Edit" }));
    const form = await screen.findByRole("form", { name: "Edit Hidden test 1" });
    const input = (await within(form).findByLabelText("Input")) as HTMLTextAreaElement;
    expect(input.value).toHaveLength(5000);
    await user.clear(input);
    await user.type(input, "z");
    await user.click(within(form).getByRole("button", { name: "Save test case" }));

    await waitFor(() => expect(calls.some((call) => call.method === "PUT")).toBe(true));
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ input: "z", expectedOutput: "y" });
  });

  it("confirms before deleting a test case and shows a blocked deletion", async () => {
    server("Published", {
      "DELETE /api/organizer/contests/c-1/problems/p-1/test-cases/2": () =>
        json(400, { title: "The request violates a business rule.", detail: "An internal problem in a published contest must keep at least one hidden test case." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1");

    const hidden = await screen.findByRole("region", { name: "Hidden test cases" });
    await user.click(within(hidden).getByRole("button", { name: "Delete…" }));
    await user.click(within(hidden).getByRole("button", { name: "Delete test case" }));

    expect((await within(hidden).findByRole("alert")).textContent).toBe("An internal problem in a published contest must keep at least one hidden test case.");
  });

  it("stops offering samples once a problem has three", async () => {
    const sample = internalProblem.testCases[0]!;
    server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () =>
        json(200, {
          ...internalProblem,
          testCases: [sample, { ...sample, position: 3 }, { ...sample, position: 4 }, internalProblem.testCases[1]],
        }),
    });

    renderApp("/organizer/contests/c-1/problems/p-1");

    expect(await screen.findByText("This problem has the maximum of 3 samples.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add sample" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add hidden test case" })).toBeTruthy();
  });

  it("warns when there is no hidden test case yet", async () => {
    server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () => json(200, { ...internalProblem, testCases: [internalProblem.testCases[0]] }),
    });

    renderApp("/organizer/contests/c-1/problems/p-1");

    expect(await screen.findByText("Add at least one hidden test case before the contest can be published.")).toBeTruthy();
  });

  it("shows a Toph reference only to the organizer, with the participant note", async () => {
    server("Draft");

    renderApp("/organizer/contests/c-1/problems/p-2");

    expect(await screen.findByText("add-them-up")).toBeTruthy();
    expect(screen.getByText(/Participants can't see a statement for this problem yet/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Samples" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Statement" })).toBeNull();
  });

  it("locks the problem once the contest has started", async () => {
    server("Running");

    renderApp("/organizer/contests/c-1/problems/p-1");

    expect(await screen.findByText("This contest has started, so its problems are locked.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit problem" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add sample" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete…" })).toBeNull();
  });
});


describe("practice library problems", () => {
  const L = practiceLibraryId;
  const library = { ...contest("Finalized"), id: L, title: "Practice library", isPracticeLibrary: true };

  function libraryServer(extra: Parameters<typeof installFakeServer>[0] = {}) {
    return installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      [`GET /api/organizer/contests/${L}`]: () => json(200, { contest: library, problemCount: 1 }),
      [`GET /api/organizer/contests/${L}/problems/p-1`]: () => json(200, { ...internalProblem, contestId: L }),
      "GET /api/submission-languages": () => json(200, [{ id: "cpp17", name: "C++17 (GCC)" }]),
      "GET /api/practice/problems": () => json(200, []),
      ...extra,
    });
  }

  function practiceNavLink() {
    return within(screen.getAllByRole("navigation", { name: "Main" })[0]!).getByRole("link", { name: "Gym" });
  }

  it("adds a practice problem on a practice route, highlighting Practice and returning to practice on cancel", async () => {
    libraryServer();
    const router = renderApp("/organizer/gym/problems/new/internal");

    expect(await screen.findByText("Gym problems are judged on hidden test cases, so a new one must start with one.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/gym/problems/new/internal");
    expect(screen.queryByRole("checkbox", { name: /Add one now/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/gym");
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Gym", "/gym"]]);
    expect(practiceNavLink().getAttribute("aria-current")).toBe("page");
    const main = screen.getAllByRole("navigation", { name: "Main" })[0]!;
    expect(within(main).getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page").map((link) => link.textContent)).toEqual(["Gym"]);
  });

  it("hides the label for practice problems and opens the saved problem on its practice route", async () => {
    const calls = libraryServer({
      [`POST /api/organizer/contests/${L}/problems/internal`]: () => json(201, { ...internalProblem, id: "p-9", contestId: L, label: "P4" }),
      [`GET /api/organizer/contests/${L}/problems/p-9`]: () => json(200, { ...internalProblem, id: "p-9", contestId: L, label: "P4" }),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/gym/problems/new/internal");

    await screen.findByText(/must start with one/);
    expect(screen.queryByLabelText(/^Label/)).toBeNull();
    await user.type(screen.getByLabelText(/^Title/), "Even or Odd");
    await user.type(screen.getByLabelText(/^Legend/), "Print Even or Odd.");
    await user.type(screen.getByLabelText("Input"), "4");
    await user.type(screen.getByLabelText("Expected output"), "Even");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/organizer/gym/problems/p-9"));
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ title: "Even or Odd" });
  });

  it("edits a practice problem on its practice route and links back to it", async () => {
    libraryServer({ [`PUT /api/organizer/contests/${L}/problems/p-1/internal`]: () => json(200, { ...internalProblem, contestId: L }) });
    const user = userEvent.setup();
    const router = renderApp("/organizer/gym/problems/p-1/edit");

    expect(((await screen.findByLabelText(/^Title/)) as HTMLInputElement).value).toBe("Sum of Two");
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Gym", "/gym"],
      ["Sum of Two", "/organizer/gym/problems/p-1"],
    ]);
    expect(screen.getByRole("link", { name: "Cancel" }).getAttribute("href")).toBe("/organizer/gym/problems/p-1");
    expect(practiceNavLink().getAttribute("aria-current")).toBe("page");

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await user.click(await screen.findByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/organizer/gym/problems/p-1"));
  });

  it("sets the difficulty and tags of a Gym problem", async () => {
    const calls = libraryServer({
      [`PUT /api/organizer/contests/${L}/problems/p-1/classification`]: () => json(200, { ...internalProblem, contestId: L, difficulty: "Medium", tags: ["Greedy", "Sorting"] }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/gym/problems/p-1");

    const section = await screen.findByRole("region", { name: "Gym details" });
    expect(within(section).getByRole("radio", { name: "Not set" })).toHaveProperty("checked", true);
    await user.click(within(section).getByRole("radio", { name: "Medium" }));
    await user.click(within(section).getByRole("checkbox", { name: "Greedy" }));
    await user.click(within(section).getByRole("checkbox", { name: "Sorting" }));
    await user.click(within(section).getByRole("button", { name: "Save Gym details" }));

    expect(await within(section).findByText("Gym details saved.")).toBeTruthy();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ difficulty: "Medium", tags: ["Greedy", "Sorting"] });
  });

  it("keeps practice problems editable and returns to practice after deleting", async () => {
    libraryServer({ [`DELETE /api/organizer/contests/${L}/problems/p-1`]: () => json(204) });
    const user = userEvent.setup();
    renderApp("/organizer/gym/problems/p-1");

    expect((await screen.findByRole("link", { name: "Edit problem" })).getAttribute("href")).toBe("/organizer/gym/problems/p-1/edit");
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Gym" }).getAttribute("href")).toBe("/gym");
    expect(screen.getByRole("link", { name: "Edit problem" }).getAttribute("href")).toBe("/organizer/gym/problems/p-1/edit");
    expect(screen.queryByText(/problems are locked/)).toBeNull();
    const deleteSection = screen.getByRole("region", { name: "Delete problem" });
    await user.click(within(deleteSection).getByRole("button", { name: "Delete…" }));
    await user.click(within(deleteSection).getByRole("button", { name: "Delete problem" }));

    expect(await screen.findByText("Problem deleted.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Gym" })).toBeTruthy();
  });

  it.each([
    ["/organizer/gym/problems/new/toph", "/organizer/gym/problems/new/internal"],
    ["/practice", "/gym"],
    ["/organizer/practice/problems/new/internal", "/organizer/gym/problems/new/internal"],
    ["/organizer/practice/problems/p-1", "/organizer/gym/problems/p-1"],
    ["/organizer/practice/problems/p-1/edit", "/organizer/gym/problems/p-1/edit"],
    [`/organizer/contests/${L}/problems/new/internal`, "/organizer/gym/problems/new/internal"],
    [`/organizer/contests/${L}/problems/new/toph`, "/organizer/gym/problems/new/internal"],
    [`/organizer/contests/${L}/problems/p-1`, "/organizer/gym/problems/p-1"],
    [`/organizer/contests/${L}/problems/p-1/edit`, "/organizer/gym/problems/p-1/edit"],
    [`/organizer/contests/${L}`, "/gym"],
    [`/organizer/contests/${L}/scoreboard`, "/gym"],
    [`/contests/${L}`, "/gym"],
    [`/contests/${L}/scoreboard`, "/gym"],
  ])("redirects %s to %s", async (from, to) => {
    libraryServer();
    const router = renderApp(from);

    await waitFor(() => expect(router.state.location.pathname).toBe(to));
    expect(router.state.location.pathname).not.toContain(L);
  });

  it("keeps the query string when an old Practice link redirects", async () => {
    libraryServer();
    const router = renderApp("/practice?difficulty=Easy");

    await waitFor(() => expect(router.state.location.pathname).toBe("/gym"));
    expect(router.state.location.search).toBe("?difficulty=Easy");
  });

  it("leaves other contests and the student practice problem page alone", () => {
    expect(practiceRedirect("/organizer/contests/c-1/problems/new/internal")).toBeNull();
    expect(practiceRedirect("/organizer/contests/c-1")).toBeNull();
    expect(practiceRedirect("/contests/c-1")).toBeNull();
    expect(practiceRedirect(`/contests/${L}/problems/p-1`)).toBeNull();
  });
});

describe("adding a problem from the Gym", () => {
  const L = practiceLibraryId;
  const gymProblems: ProblemSummary[] = [
    { id: "g-1", label: "P1", title: "Even or Odd", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 262144, sampleCount: 2, hiddenCount: 12 },
    { id: "g-2", label: "P2", title: "Leap Year", type: "Internal", timeLimitMs: 2000, memoryLimitKb: 131072, sampleCount: 1, hiddenCount: 10 },
  ];
  const copied: ProblemDetail = { ...internalProblem, id: "p-9", label: "C", title: "Even or Odd" };

  function gymServer(phase: ContestPhase, extra: Parameters<typeof installFakeServer>[0] = {}) {
    return server(phase, {
      [`GET /api/organizer/contests/${L}/problems`]: () => json(200, gymProblems),
      "POST /api/organizer/contests/c-1/problems/from-gym": () => json(201, copied),
      "GET /api/organizer/contests/c-1/problems/p-9": () => json(200, copied),
      ...extra,
    });
  }

  it("offers it next to the other ways of adding a problem", async () => {
    server("Draft");
    renderApp("/organizer/contests/c-1");

    expect((await screen.findByRole("link", { name: "Add from Gym" })).getAttribute("href")).toBe("/organizer/contests/c-1/problems/new/gym");
  });

  it("warns that Gym problems are public and copies the chosen one under the next free label", async () => {
    const calls = gymServer("Draft");
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests/c-1/problems/new/gym");

    expect(await screen.findByRole("heading", { level: 1, name: "Add a problem from the Gym" })).toBeTruthy();
    const warning = screen.getByRole("status");
    expect(within(warning).getByText("Gym problems are public.")).toBeTruthy();
    expect(within(warning).getByText(/Students may have already seen or solved this problem/)).toBeTruthy();
    expect(within(warning).getByText(/Later edits to either one don't change the other/)).toBeTruthy();
    expect(screen.getByText(`P2 · ${formatLimits(gymProblems[1]!)} · 1 sample, 10 hidden`)).toBeTruthy();
    expect((screen.getByLabelText("Label in this contest") as HTMLInputElement).value).toBe("C");

    await user.click(screen.getByRole("radio", { name: /Even or Odd/ }));
    await user.click(screen.getByRole("button", { name: "Copy into contest" }));

    expect(await screen.findByText("Problem copied from the Gym.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/contests/c-1/problems/p-9");
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ gymProblemId: "g-1", label: "C" });
  });

  it("searches by title and asks for a choice before copying", async () => {
    const calls = gymServer("Published");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/gym");

    await user.type(await screen.findByRole("searchbox", { name: "Search the Gym" }), "leap");
    expect(screen.getAllByRole("radio").map((radio) => radio.closest("label")?.querySelector("span span")?.textContent)).toEqual(["Leap Year"]);
    await user.click(screen.getByRole("button", { name: "Copy into contest" }));

    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Choose a Gym problem to add.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.clear(screen.getByRole("searchbox", { name: "Search the Gym" }));
    await user.type(screen.getByRole("searchbox", { name: "Search the Gym" }), "graphs");
    expect(screen.getByText("No Gym problems match your search.")).toBeTruthy();
  });

  it("shows the server's answer when the label is taken", async () => {
    gymServer("Draft", {
      "POST /api/organizer/contests/c-1/problems/from-gym": () =>
        json(400, { title: "The request violates a business rule.", detail: "Problem label 'A' is already used in this contest." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/gym");

    await user.click(await screen.findByRole("radio", { name: /Leap Year/ }));
    await user.clear(screen.getByLabelText("Label in this contest"));
    await user.type(screen.getByLabelText("Label in this contest"), "A");
    await user.click(screen.getByRole("button", { name: "Copy into contest" }));

    expect(await screen.findByText("Problem label 'A' is already used in this contest.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy into contest" })).toHaveProperty("disabled", false);
  });

  it("is closed once the contest starts", async () => {
    gymServer("Running");
    renderApp("/organizer/contests/c-1/problems/new/gym");

    expect(await screen.findByRole("heading", { name: "Problems can no longer be changed" })).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("picks the first unused letter for the label", () => {
    expect(nextFreeLabel([])).toBe("A");
    expect(nextFreeLabel(["a", "B", "D"])).toBe("C");
    expect(nextFreeLabel([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"])).toBe("");
  });
});

describe("copying a finalized contest's problems to the Gym", () => {
  const L = practiceLibraryId;
  const more: ProblemSummary[] = [
    ...summaries,
    { id: "p-3", label: "C", title: "Graph Walk", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 131072, sampleCount: 2, hiddenCount: 10 },
  ];

  function finalizedServer(extra: Parameters<typeof installFakeServer>[0] = {}) {
    let gym: ProblemSummary[] = [{ id: "g-1", label: "P1", title: "sum of two ", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 262144, sampleCount: 1, hiddenCount: 3 }];
    return server("Finalized", {
      "GET /api/organizer/contests/c-1/problems": () => json(200, more),
      [`GET /api/organizer/contests/${L}/problems`]: () => json(200, gym),
      "POST /api/organizer/contests/c-1/problems/copy-to-gym": () => {
        gym = [...gym, { ...more[0]!, id: "g-2", label: "P2" }, { ...more[2]!, id: "g-3", label: "P3" }];
        return json(200, [{ id: "g-2", label: "P2", title: "Sum of Two" }, { id: "g-3", label: "P3", title: "Graph Walk" }]);
      },
      ...extra,
    });
  }

  it("lists only internal problems, warns about matching titles and copies the chosen ones", async () => {
    const calls = finalizedServer();
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    const section = await screen.findByRole("region", { name: "Copy to the Gym" });
    await within(section).findByRole("checkbox", { name: /Sum of Two/ });
    expect(within(section).getAllByRole("checkbox").map((box) => box.closest("label")?.querySelector(".font-semibold")?.textContent)).toEqual(["Sum of Two", "Graph Walk"]);
    expect(within(section).getByText("Toph problems can't be copied into the Gym, so they aren't listed.")).toBeTruthy();
    expect(within(section).getAllByText(/A Gym problem already has this title/)).toHaveLength(1);

    await user.click(within(section).getByRole("checkbox", { name: /Graph Walk/ }));
    await user.click(within(section).getByRole("checkbox", { name: /Sum of Two/ }));
    await user.click(within(section).getByRole("button", { name: "Copy 2 problems to the Gym" }));

    expect(await within(section).findByText(/Copied to the Gym: Sum of Two \(P2\), Graph Walk \(P3\)\./)).toBeTruthy();
    expect(within(section).getByRole("link", { name: "Open the Gym" }).getAttribute("href")).toBe("/gym");
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ problemIds: ["p-3", "p-1"] });
    expect(within(section).getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(true);
    await waitFor(() => expect(within(section).getAllByText(/A Gym problem already has this title/)).toHaveLength(2));
    expect(within(section).getByText(/Copied to the Gym: Sum of Two \(P2\), Graph Walk \(P3\)\./)).toBeTruthy();
  });

  it("asks for a choice and shows the server's answer", async () => {
    const calls = finalizedServer({
      "POST /api/organizer/contests/c-1/problems/copy-to-gym": () =>
        json(400, { title: "The request violates a business rule.", detail: "A Gym problem needs at least one hidden test case." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    const section = await screen.findByRole("region", { name: "Copy to the Gym" });
    await user.click(await within(section).findByRole("button", { name: "Copy to the Gym" }));
    expect(within(section).getByRole("alert").textContent).toBe("Choose at least one problem to copy.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(within(section).getByRole("checkbox", { name: /Graph Walk/ }));
    await user.click(within(section).getByRole("button", { name: "Copy to the Gym" }));
    expect(await within(section).findByText("A Gym problem needs at least one hidden test case.")).toBeTruthy();
  });

  it("is offered only after the final standings are published", async () => {
    server("Ended");
    renderApp("/organizer/contests/c-1");

    await screen.findByRole("table", { name: "Contest problems" });
    expect(screen.queryByRole("region", { name: "Copy to the Gym" })).toBeNull();
  });
});

describe("statement check before saving", () => {
  const complete = { hasSample: true, hasHidden: true, adding: false, constraints: "1 ≤ n ≤ 10", timeLimit: "1000", memoryLimit: "256" };

  it("lists every missing part and nothing when the problem is complete", () => {
    expect(statementWarnings(complete)).toEqual([]);
    expect(statementWarnings({ hasSample: false, hasHidden: false, adding: false, constraints: "  \n", timeLimit: " ", memoryLimit: "" })).toEqual([
      "No sample test.",
      "No hidden test. Submissions are judged on hidden tests.",
      "Constraints are empty.",
      "Time limit is missing.",
      "Memory limit is missing.",
    ]);
    expect(statementWarnings({ ...complete, hasSample: false, adding: true })).toEqual(["No sample test yet. Add samples on the problem page after saving."]);
  });

  it("warns before adding and saves only when asked to save anyway", async () => {
    const calls = server("Draft", {
      "POST /api/organizer/contests/c-1/problems/internal": () => json(201, internalProblem),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/new/internal");

    await user.type(await screen.findByLabelText("Label"), "A");
    await user.type(screen.getByLabelText("Title"), "Sum of Two");
    await user.type(screen.getByLabelText(/^Legend/), "Print a + b.");
    await user.clear(screen.getByLabelText("Time limit (ms)"));
    await user.click(screen.getByRole("button", { name: "Add problem" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Check before saving" });
    expect(within(dialog).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "No sample test yet. Add samples on the problem page after saving.",
      "No hidden test. Submissions are judged on hidden tests.",
      "Constraints are empty.",
      "Time limit is missing.",
    ]);
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Time limit (ms)"), "1000");
    await user.type(screen.getByLabelText(/^Constraints/), "1 ≤ a, b ≤ 10");
    await user.click(screen.getByRole("button", { name: "Add problem" }));
    expect(within(await screen.findByRole("alertdialog")).getAllByRole("listitem")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Save anyway" }));

    await waitFor(() => expect(calls.some((call) => call.method === "POST")).toBe(true));
  });

  it("saves a complete problem without asking", async () => {
    const calls = server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () => json(200, { ...internalProblem, statement: "Print a + b.\n\n## Constraints\n1 ≤ a ≤ 10" }),
      "PUT /api/organizer/contests/c-1/problems/p-1/internal": () => json(200, internalProblem),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/problems/p-1/edit");

    await screen.findByLabelText("Title");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Problem saved.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(calls.some((call) => call.method === "PUT")).toBe(true);
  });
});

describe("judged test numbers", () => {
  it("numbers every test in judging order, samples included, matching the test list", async () => {
    expect(judgedTestNumber([{ position: 2 }, { position: 5 }, { position: 4 }], 5)).toBe(3);
    expect(judgedTestNumber([{ position: 2 }], 9)).toBeNull();

    server("Draft", {
      "GET /api/organizer/contests/c-1/problems/p-1": () =>
        json(200, {
          ...internalProblem,
          testCases: [
            { position: 1, isSample: false, inputPreview: "h1", inputLength: 2, outputPreview: "1", outputLength: 1 },
            { position: 2, isSample: false, inputPreview: "h2", inputLength: 2, outputPreview: "2", outputLength: 1 },
            { position: 4, isSample: true, inputPreview: "s1", inputLength: 2, outputPreview: "3", outputLength: 1 },
          ],
        }),
    });
    renderApp("/organizer/contests/c-1/problems/p-1");

    const samples = await screen.findByRole("region", { name: "Samples" });
    const hidden = screen.getByRole("region", { name: "Hidden test cases" });
    expect(within(samples).getByText("Test 3")).toBeTruthy();
    expect(within(hidden).getAllByText(/^Test \d$/).map((tag) => tag.textContent)).toEqual(["Test 1", "Test 2"]);
  });
});
