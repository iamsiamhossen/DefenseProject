import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installFakeServer, json, organizer, renderApp } from "../test/fakeServer";
import type { Submission, SubmissionStatus, Verdict } from "../submissions/submissionsApi";
import { judgingRefreshMs, type JudgingMonitor } from "./judgingApi";

const serverTime = "2026-11-29T10:00:00Z";

function submission(id: string, status: SubmissionStatus, verdict: Verdict | null, isPractice = false): Submission {
  return {
    id,
    problemId: "p-1",
    problemLabel: "A",
    problemTitle: "Sum of Two",
    language: "cpp17",
    languageName: "C++17 (GCC)",
    submittedBy: "Anika Rahman",
    receivedAt: "2026-11-29T09:55:00Z",
    status,
    verdict,
    executionTimeMs: null,
    memoryKb: null,
    isPractice,
  };
}

function monitor(queue: Partial<JudgingMonitor["queue"]> = {}): JudgingMonitor {
  return {
    queue: {
      serverTime,
      judge0Configured: true,
      pending: 2,
      processing: 1,
      awaitingRemoteVerdict: 0,
      failed: 0,
      oldestWaitingAt: "2026-11-29T09:59:30Z",
      lastJudgedAt: "2026-11-29T09:59:50Z",
      ...queue,
    },
    submissions: [
      { contestId: "c-1", contestTitle: "Monthly 12", submission: submission("s-2", "Completed", "Accepted"), participant: "Null Pointers", failureReason: null, failedTestNumber: null },
      { contestId: "c-2", contestTitle: "Monthly 11", submission: submission("s-1", "Failed", null, true), participant: "Anika Rahman", failureReason: "Judge0 timed out.", failedTestNumber: null },
    ],
  };
}

function server(body: () => JudgingMonitor) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, organizer),
    "GET /api/organizer/judging": () => json(200, body()),
    "GET /api/organizer/judging?status=Failed": () => json(200, { ...body(), submissions: body().submissions.slice(1) }),
  });
}

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

describe("judging monitor", () => {
  it("shows the judge queue and the latest submissions across contests", async () => {
    server(() => monitor());
    const user = userEvent.setup();
    renderApp("/organizer/contests");

    await user.click(await screen.findByRole("link", { name: "Judging" }));

    const queue = await screen.findByRole("region", { name: "Judge queue" });
    expect(within(queue).getByText("In queue").nextSibling?.textContent).toBe("2");
    expect(within(queue).getByText("Judging").nextSibling?.textContent).toBe("1");
    expect(within(queue).getByText("Configured")).toBeTruthy();
    expect(screen.getByText(/Judging is keeping up/)).toBeTruthy();

    const table = screen.getByRole("table", { name: "Latest submissions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]!).getByRole("link", { name: "Monthly 12" }).getAttribute("href")).toBe("/organizer/contests/c-1/submissions");
    expect(within(rows[0]!).getByText("Null Pointers")).toBeTruthy();
    expect(within(rows[1]!).getByText("After the contest")).toBeTruthy();
    expect(within(rows[1]!).getByText("Judge0 timed out.")).toBeTruthy();
  });

  it("warns about failed, slow and unconfigured judging", async () => {
    server(() => monitor({ judge0Configured: false, failed: 3, oldestWaitingAt: "2026-11-29T09:55:00Z" }));
    renderApp("/organizer/judging");

    expect(await screen.findByText("Judge0 isn't configured on this server, so internal submissions stay in the queue until it is.")).toBeTruthy();
    expect(screen.getByText(/3 submissions failed to judge\./)).toBeTruthy();
    expect(screen.getByText(/Judging is slow: the oldest waiting submission has waited 5 minutes\./)).toBeTruthy();
  });

  it("filters the latest submissions by status", async () => {
    const calls = server(() => monitor());
    const user = userEvent.setup();
    renderApp("/organizer/judging");

    await screen.findByRole("table", { name: "Latest submissions" });
    await user.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "Judging failed" }));

    await screen.findByText("Judge0 timed out.");
    expect(screen.queryByText("Null Pointers")).toBeNull();
    expect(calls.some((call) => call.path === "/api/organizer/judging?status=Failed")).toBe(true);
  });

  it("refreshes every 10 seconds and pauses while the tab is hidden", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pending = 2;
    const calls = server(() => monitor({ pending }));
    renderApp("/organizer/judging");
    await screen.findByRole("region", { name: "Judge queue" });
    const monitorCalls = () => calls.filter((call) => call.path === "/api/organizer/judging").length;
    expect(monitorCalls()).toBe(1);

    pending = 9;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(judgingRefreshMs);
    });
    expect(monitorCalls()).toBe(2);
    expect(within(screen.getByRole("region", { name: "Judge queue" })).getByText("In queue").nextSibling?.textContent).toBe("9");

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(judgingRefreshMs * 3);
    });
    expect(monitorCalls()).toBe(2);
  });
});

describe("judging monitor verdicts", () => {
  it("shows the test a submission failed on", async () => {
    server(() => {
      const body = monitor();
      return { ...body, submissions: [{ ...body.submissions[0]!, submission: { ...body.submissions[0]!.submission, verdict: "TimeLimitExceeded" }, failedTestNumber: 2 }] };
    });
    renderApp("/organizer/judging");

    expect(await screen.findByText("Time limit exceeded on test 2")).toBeTruthy();
  });
});
