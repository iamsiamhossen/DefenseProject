import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import { historyRefreshMs } from "../submissions/SubmissionHistory";
import type { OrganizerSubmission, Submission } from "../submissions/submissionsApi";
import { installFakeServer, json, organizer, renderApp } from "../test/fakeServer";

const contest = (phase: ContestPhase = "Ended"): ContestDetails => ({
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

const submission = (overrides: Partial<Submission> = {}): Submission => ({
  id: "s-1",
  problemId: "p-1",
  problemLabel: "A",
  problemTitle: "Sum of Two",
  language: "cpp17",
  languageName: "C++17 (GCC)",
  submittedBy: "Bashir Ahmed",
  receivedAt: "2030-01-06T03:15:42Z",
  status: "Pending",
  verdict: null,
  executionTimeMs: null,
  memoryKb: null,
  isPractice: false,
  ...overrides,
});

const item = (overrides: Partial<Submission> = {}, extra: Partial<OrganizerSubmission> = {}): OrganizerSubmission => ({
  submission: submission(overrides),
  participant: "Team Balloon",
  failureReason: null,
  cancellationReason: null,
  failedTestNumber: null,
  ...extra,
});

const failed = item({ id: "s-3", status: "Failed" }, { failureReason: "Judge0 returned HTTP 503 when creating test 1" });
const accepted = item({ id: "s-2", status: "Completed", verdict: "Accepted", executionTimeMs: 31, memoryKb: 3072 }, { participant: "Anika Rahman" });
const cancelled = item(
  { id: "s-1", status: "Cancelled", problemLabel: "B", problemTitle: "Balloon Count", submittedBy: "Anika Rahman" },
  { participant: "Anika Rahman", cancellationReason: "Duplicate remote run" },
);

const list = "GET /api/organizer/contests/c-1/submissions";

function server(extra: Parameters<typeof installFakeServer>[0] = {}, phase: ContestPhase = "Ended") {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/contests/c-1": () => json(200, { contest: contest(phase), problemCount: 2 }),
    [list]: () => json(200, [failed, accepted, cancelled]),
    ...extra,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("organizer submission review", () => {
  it("lists submissions with their judging status, participant and reasons", async () => {
    server();
    renderApp("/organizer/contests/c-1/submissions");

    expect(await screen.findByRole("heading", { level: 1, name: "Submissions" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "KYAU Monthly Contest 12" }).getAttribute("href")).toBe("/organizer/contests/c-1");
    const table = await screen.findByRole("table", { name: "Contest submissions" });
    const groups = within(table).getAllByRole("rowgroup").slice(1);
    expect(groups.map((group) => within(group).getAllByRole("row").map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent)))).toEqual([
      [
        [expect.any(String), "Judging failed", "ASum of Two", "Team Balloonby Bashir Ahmed", "C++17 (GCC)", "", "View codeRetryCancel…"],
        ["Failure reason: Judge0 returned HTTP 503 when creating test 1"],
      ],
      [[expect.any(String), "Accepted", "ASum of Two", "Anika Rahmanby Bashir Ahmed", "C++17 (GCC)", "31 ms, 3 MB", "View codeRejudge"]],
      [
        [expect.any(String), "Cancelled", "BBalloon Count", "Anika Rahman", "C++17 (GCC)", "", "View code"],
        ["Cancellation reason: Duplicate remote run"],
      ],
    ]);
    const rows = groups.map((group) => within(group).getAllByRole("row")[0]!);
    expect(screen.getByText("3 submissions")).toBeTruthy();
    expect(within(rows[0]!).getByRole("button", { name: "Retry the submission for A Sum of Two from Team Balloon" })).toBeTruthy();
    expect(within(rows[0]!).getByRole("button", { name: "Cancel the submission for A Sum of Two from Team Balloon" })).toBeTruthy();
    expect(within(rows[1]!).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "View the code of the submission for A Sum of Two from Anika Rahman",
      "Rejudge the submission for A Sum of Two from Anika Rahman",
    ]);
    expect(within(rows[2]!).getAllByRole("button").map((button) => button.textContent)).toEqual(["View code"]);
  });

  it("shows a submission's source code under its row and hides it again", async () => {
    const sourceCode = "int main() {\n  return 0;\n}";
    const calls = server({ "GET /api/organizer/contests/c-1/submissions/s-2": () => json(200, { ...accepted, sourceCode }) }, "Running");
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    const view = await screen.findByRole("button", { name: "View the code of the submission for A Sum of Two from Anika Rahman" });
    expect(view.getAttribute("aria-expanded")).toBe("false");
    await user.click(view);

    const panel = await screen.findByRole("region", { name: "Source code" });
    expect(within(panel).getByText(/return 0;/).textContent).toBe(sourceCode);
    expect(within(panel).getByRole("button", { name: "Copy source code" })).toBeTruthy();
    expect(view.textContent).toBe("Hide code");
    expect(view.getAttribute("aria-expanded")).toBe("true");
    expect(calls.filter((call) => call.path === "/api/organizer/contests/c-1/submissions/s-2")).toHaveLength(1);

    await user.click(view);
    expect(screen.queryByRole("region", { name: "Source code" })).toBeNull();
    expect(view.textContent).toBe("View code");
  });

  it("shows why the code couldn't load in the submission's row", async () => {
    server({ "GET /api/organizer/contests/c-1/submissions/s-2": () => json(404, { title: "Not Found", status: 404 }) });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: "View the code of the submission for A Sum of Two from Anika Rahman" }));

    expect((await screen.findByRole("alert")).textContent).toBe("The code couldn't be loaded. Try again.");
  });

  it("rejudges one judged submission or every one for a chosen problem after confirmation", async () => {
    const problems = [
      { id: "p-1", label: "A", title: "Sum of Two", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 65536, sampleCount: 1, hiddenCount: 2 },
      { id: "p-9", label: "C", title: "Remote", type: "Toph", timeLimitMs: null, memoryLimitKb: null, sampleCount: 0, hiddenCount: 0 },
    ];
    const calls = server({
      "GET /api/organizer/contests/c-1/problems": () => json(200, problems),
      "POST /api/organizer/contests/c-1/submissions/s-2/rejudge": () => json(204),
      "POST /api/organizer/contests/c-1/submissions/rejudge?problemId=p-1": () => json(200, { rejudged: 4 }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: "Rejudge the submission for A Sum of Two from Anika Rahman" }));
    expect(await screen.findByText("The submission for A Sum of Two from Anika Rahman is queued for rejudging.")).toBeTruthy();

    const panel = screen.getByRole("region", { name: "Rejudge" });
    expect(within(panel).getAllByRole("option").map((option) => option.textContent)).toEqual(["All problems", "A Sum of Two"]);
    await user.selectOptions(within(panel).getByLabelText("Problem"), "p-1");
    await user.click(within(panel).getByRole("button", { name: "Rejudge…" }));
    expect(within(panel).getByText("Rejudge every judged submission for problem A Sum of Two?")).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Keep verdicts" }));
    expect(calls.some((call) => call.path.endsWith("/submissions/rejudge?problemId=p-1"))).toBe(false);

    await user.click(within(panel).getByRole("button", { name: "Rejudge…" }));
    await user.click(within(panel).getByRole("button", { name: "Rejudge submissions" }));
    expect(await screen.findByText("4 submissions for problem A Sum of Two are queued for judging again.")).toBeTruthy();
  });

  it("offers no contest rejudging once the final standings are published", async () => {
    server(
      {
        "GET /api/organizer/contests/c-1/problems": () =>
          json(200, [{ id: "p-1", label: "A", title: "Sum of Two", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 65536, sampleCount: 1, hiddenCount: 2 }]),
      },
      "Finalized",
    );
    renderApp("/organizer/contests/c-1/submissions");

    expect(await screen.findByText("The final standings are published, so only submissions made after the contest can be rejudged.")).toBeTruthy();
    await screen.findByText("3 submissions");
    expect(screen.queryByRole("button", { name: /^Rejudge the submission/ })).toBeNull();
  });

  it("filters by status through the server and keeps the filter in the address", async () => {
    const calls = server({ [`${list}?status=Failed`]: () => json(200, [failed]) });
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests/c-1/submissions");

    await user.selectOptions(await screen.findByLabelText("Show"), "Failed");

    await waitFor(() => expect(screen.getByText("1 submission")).toBeTruthy());
    expect(router.state.location.search).toBe("?status=Failed");
    expect(calls.map((call) => call.path)).toContain("/api/organizer/contests/c-1/submissions?status=Failed");
  });

  it("explains empty results", async () => {
    server({ [list]: () => json(200, []), [`${list}?status=Cancelled`]: () => json(200, []) });
    renderApp("/organizer/contests/c-1/submissions");
    expect(await screen.findByText("No submissions yet.")).toBeTruthy();

    renderApp("/organizer/contests/c-1/submissions?status=Cancelled");
    expect(await screen.findByText("No submissions match this filter.")).toBeTruthy();
  });

  it("retries a failed submission and shows its new status", async () => {
    let current = [failed, accepted, cancelled];
    const calls = server({
      [list]: () => json(200, current),
      "POST /api/organizer/contests/c-1/submissions/s-3/retry": () => {
        current = [item({ id: "s-3", status: "Pending" }), accepted, cancelled];
        return json(204);
      },
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: /^Retry the submission/ }));

    expect(await screen.findByText("The submission for A Sum of Two from Team Balloon is queued for judging again.")).toBeTruthy();
    expect(await within(screen.getByRole("table")).findByText("In queue")).toBeTruthy();
    expect(screen.queryByText("Judge0 returned HTTP 503 when creating test 1")).toBeNull();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.headers["X-XSRF-TOKEN"])).toEqual(["token-1"]);
  });

  it("shows a retry the server refuses in the submission's row", async () => {
    server({
      "POST /api/organizer/contests/c-1/submissions/s-3/retry": () =>
        json(400, { status: 400, detail: "This action is not allowed for a Pending submission." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: /^Retry the submission/ }));

    expect((await screen.findByRole("alert")).textContent).toBe("This action is not allowed for a Pending submission.");
  });

  it("cancels a submission only with a reason", async () => {
    let current = [failed, accepted, cancelled];
    const calls = server({
      [list]: () => json(200, current),
      "POST /api/organizer/contests/c-1/submissions/s-3/cancel": (call) => {
        if ((call.body as { reason: string }).reason === "x") {
          return json(400, { status: 400, errors: { Reason: ["Use at most 500 characters."] } });
        }

        current = [{ ...failed, submission: { ...failed.submission, status: "Cancelled" }, cancellationReason: "Judge0 outage during the contest" }, accepted, cancelled];
        return json(204);
      },
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: /^Cancel the submission/ }));
    const reason = screen.getByLabelText("Reason for cancelling the submission for A Sum of Two from Team Balloon");
    expect(reason.getAttribute("maxlength")).toBe("500");
    await user.click(screen.getByRole("button", { name: "Cancel submission" }));
    expect(screen.getByText("Enter the reason for cancelling this submission.")).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(reason, "x");
    await user.click(screen.getByRole("button", { name: "Cancel submission" }));
    expect(await screen.findByText("Use at most 500 characters.")).toBeTruthy();

    await user.clear(reason);
    await user.type(reason, "  Judge0 outage during the contest ");
    await user.click(screen.getByRole("button", { name: "Cancel submission" }));

    expect(await screen.findByText("The submission for A Sum of Two from Team Balloon is cancelled.")).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST").at(-1)?.body).toEqual({ reason: "Judge0 outage during the contest" });
    const note = await screen.findByText((_, element) => element?.tagName === "P" && element.textContent === "Cancellation reason: Judge0 outage during the contest");
    expect(within(note.closest("tbody")!).getAllByRole("button").map((button) => button.textContent)).toEqual(["View code"]);
    expect(screen.queryByRole("button", { name: "Cancel submission" })).toBeNull();
    expect(within(note.closest("td")!).getByText("Judge0 returned HTTP 503 when creating test 1", { exact: false })).toBeTruthy();
  });

  it("keeps the submission when the organizer backs out of cancelling", async () => {
    const calls = server();
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/submissions");

    await user.click(await screen.findByRole("button", { name: /^Cancel the submission/ }));
    await user.click(screen.getByRole("button", { name: "Keep submission" }));

    expect(screen.queryByRole("button", { name: "Cancel submission" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Cancel the submission/ })).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("refreshes while submissions are still being judged", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current = [item({ id: "s-4", status: "Processing" })];
    const calls = server({ [list]: () => json(200, current) });
    renderApp("/organizer/contests/c-1/submissions");

    expect(await within(await screen.findByRole("table")).findByText("Judging")).toBeTruthy();
    current = [item({ id: "s-4", status: "Completed", verdict: "WrongAnswer" })];
    await act(async () => {
      await vi.advanceTimersByTimeAsync(historyRefreshMs);
    });
    expect(await within(screen.getByRole("table")).findByText("Wrong answer")).toBeTruthy();

    const requests = calls.filter((call) => call.path === "/api/organizer/contests/c-1/submissions").length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(historyRefreshMs * 2);
    });
    expect(calls.filter((call) => call.path === "/api/organizer/contests/c-1/submissions").length).toBe(requests);
  });
});

describe("organizer contest page", () => {
  it.each<[ContestPhase, boolean]>([
    ["Published", false],
    ["Running", true],
    ["Ended", true],
  ])("links to submission review when the contest is %s: %s", async (phase, shown) => {
    server({ "GET /api/organizer/contests/c-1/problems": () => json(200, []), "GET /api/organizer/contests/c-1/registrations": () => json(200, { individuals: [], teams: [] }) }, phase);
    renderApp("/organizer/contests/c-1");

    await screen.findByRole("heading", { level: 1, name: "KYAU Monthly Contest 12" });
    const link = screen.queryByRole("link", { name: "Review submissions" });
    expect(link?.getAttribute("href") ?? null).toBe(shown ? "/organizer/contests/c-1/submissions" : null);
  });
});

describe("failed test number", () => {
  it.each([
    ["WrongAnswer", "Wrong answer on test 3"],
    ["TimeLimitExceeded", "Time limit exceeded on test 3"],
    ["MemoryLimitExceeded", "Memory limit exceeded on test 3"],
    ["RuntimeError", "Runtime error on test 3"],
  ] as const)("shows %s with the test it failed on", async (verdict, label) => {
    server({ [list]: () => json(200, [item({ status: "Completed", verdict }, { failedTestNumber: 3 })]) });
    renderApp("/organizer/contests/c-1/submissions");

    expect(await within(await screen.findByRole("table", { name: "Contest submissions" })).findByText(label)).toBeTruthy();
  });

  it("shows only the verdict when no test number was saved", async () => {
    server({ [list]: () => json(200, [item({ status: "Completed", verdict: "WrongAnswer" })]) });
    renderApp("/organizer/contests/c-1/submissions");

    expect(await within(await screen.findByRole("table", { name: "Contest submissions" })).findByText("Wrong answer")).toBeTruthy();
  });
});
