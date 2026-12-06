import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { ContestDetails, ContestPhase } from "../contests/contestsApi";
import { installFakeServer, json, organizer, renderApp, student } from "../test/fakeServer";
import type { Clarification, OrganizerClarification } from "./clarificationsApi";

const contest = (phase: ContestPhase = "Running"): ContestDetails => ({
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

const clarification = (overrides: Partial<Clarification> = {}): Clarification => ({
  id: "q-1",
  problemId: "p-1",
  problemLabel: "A",
  problemTitle: "Sum of Two",
  isAnnouncement: false,
  isMine: true,
  askedBy: "Anika Rahman",
  question: "Can n be zero?",
  askedAt: "2030-01-06T03:20:00Z",
  status: "Open",
  audience: null,
  answer: null,
  answeredAt: null,
  ...overrides,
});

const announcement = clarification({
  id: "a-1",
  problemId: null,
  problemLabel: null,
  problemTitle: null,
  isAnnouncement: true,
  isMine: false,
  askedBy: null,
  question: null,
  askedAt: null,
  status: "Answered",
  audience: "AllParticipants",
  answer: "Sample 2 has been corrected.",
  answeredAt: "2030-01-06T03:40:00.5Z",
});

const publicAnswer = clarification({
  id: "q-2",
  isMine: false,
  askedBy: null,
  question: "Is the time limit per test?",
  status: "Answered",
  audience: "AllParticipants",
  answer: "Yes.",
  answeredAt: "2030-01-06T03:30:00Z",
});

const problems = [{ id: "p-1", label: "A", title: "Sum of Two", timeLimitMs: 1000, memoryLimitKb: 65536 }];

const list = "GET /api/contests/c-1/clarifications";

function studentServer(items: Clarification[], extra: Parameters<typeof installFakeServer>[0] = {}) {
  return installFakeServer({
    "GET /api/auth/me": () => json(200, student),
    "GET /api/contests/c-1": () => json(200, contest()),
    "GET /api/contests/c-1/problems": () => json(200, problems),
    [list]: () => json(200, items),
    ...extra,
  });
}

beforeEach(() => localStorage.clear());

describe("participant clarifications", () => {
  it("lists announcements, public answers and own questions, and marks them seen", async () => {
    studentServer([announcement, publicAnswer, clarification()]);
    renderApp("/contests/c-1/clarifications");

    expect(await screen.findByRole("heading", { level: 1, name: "Clarifications" })).toBeTruthy();
    const items = await screen.findAllByRole("article");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^AnnouncementNewGeneral/),
      expect.stringMatching(/^Public answerNewASum of Two/),
      expect.stringMatching(/^Your questionASum of TwoAsked by Anika Rahman/),
    ]);
    expect(items[0]!.textContent).toContain("Sample 2 has been corrected.");
    expect(items[1]!.textContent).toContain("Is the time limit per test?");
    expect(items[2]!.textContent).toContain("Waiting for an answer from the judges.");
    await waitFor(() => expect(localStorage.getItem("kyau-clarifications-seen:c-1")).toBe("2030-01-06T03:40:00.5Z"));
  });

  it("sends a question about the problem chosen in the workspace", async () => {
    const asked = clarification({ id: "q-9", question: "Are the numbers distinct?" });
    const calls = studentServer([], { "POST /api/contests/c-1/clarifications": () => json(201, asked) });
    const user = userEvent.setup();
    renderApp("/contests/c-1/clarifications?problem=p-1");

    await screen.findByRole("option", { name: "A. Sum of Two" });
    expect((screen.getByLabelText("Subject") as HTMLSelectElement).value).toBe("p-1");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(await screen.findByText("Write your question.")).toBeTruthy();

    await user.type(screen.getByLabelText("Question", { exact: false }), "  Are the numbers distinct?  ");
    await user.click(screen.getByRole("button", { name: "Send question" }));

    expect(await screen.findByText("Question sent. The judges' answer will appear below.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST" && call.path === "/api/contests/c-1/clarifications")?.body).toEqual({
      problemId: "p-1",
      question: "Are the numbers distinct?",
    });
    expect(screen.getAllByRole("article")[0]!.textContent).toContain("Are the numbers distinct?");
  });

  it("shows the rate limit message and keeps the question", async () => {
    studentServer([], {
      "POST /api/contests/c-1/clarifications": () =>
        json(429, { title: "Too many questions", status: 429, detail: "You can send a question once every 30 seconds. Wait a moment and try again." }),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/clarifications");

    await user.type(await screen.findByLabelText("Question", { exact: false }), "Second question");
    await user.click(screen.getByRole("button", { name: "Send question" }));

    expect((await screen.findByRole("alert")).textContent).toBe("You can send a question once every 30 seconds. Wait a moment and try again.");
    expect((screen.getByLabelText("Question", { exact: false }) as HTMLTextAreaElement).value).toBe("Second question");
  });

  it("says when questions are closed", async () => {
    studentServer([], { "GET /api/contests/c-1": () => json(200, contest("Ended")) });
    renderApp("/contests/c-1/clarifications");

    expect(await screen.findByText("Questions closed when the contest ended.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send question" })).toBeNull();
  });
});

describe("clarification notice in the workspace", () => {
  it("announces the newest unread answer and can be dismissed", async () => {
    localStorage.setItem("kyau-clarifications-seen:c-1", "2030-01-06T03:00:00Z");
    studentServer([announcement, publicAnswer], {
      "GET /api/contests/c-1/problems/p-1": () => json(200, { ...problems[0], statement: "Print a + b.", samples: [] }),
      "GET /api/submission-languages": () => json(200, []),
      "GET /api/contests/c-1/submissions?problemId=p-1": () => json(200, []),
    });
    const user = userEvent.setup();
    renderApp("/contests/c-1/problems/p-1");

    const notice = await screen.findByText("New announcement");
    const box = notice.closest("[role=status]") as HTMLElement;
    expect(within(box).getByText("Sample 2 has been corrected.")).toBeTruthy();
    expect(within(box).getByRole("link", { name: "Read clarifications (2 new)" }).getAttribute("href")).toBe("/contests/c-1/clarifications");
    expect(screen.getByRole("link", { name: "Ask about this problem" }).getAttribute("href")).toBe("/contests/c-1/clarifications?problem=p-1");

    await user.click(within(box).getByRole("button", { name: "Dismiss" }));

    await waitFor(() => expect(screen.queryByText("New announcement")).toBeNull());
    expect(screen.getByRole("link", { name: "Ask about this problem" })).toBeTruthy();
  });
});

describe("organizer clarifications", () => {
  const question = (overrides: Partial<Clarification> = {}): OrganizerClarification => ({
    clarification: clarification({ isMine: false, ...overrides }),
    participant: "Anika Rahman",
    answeredBy: null,
  });

  function organizerServer(items: OrganizerClarification[], extra: Parameters<typeof installFakeServer>[0] = {}) {
    return installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest(), problemCount: 1 }),
      "GET /api/organizer/contests/c-1/problems": () =>
        json(200, [{ id: "p-1", label: "A", title: "Sum of Two", type: "Internal", timeLimitMs: 1000, memoryLimitKb: 65536, sampleCount: 1, hiddenCount: 1 }]),
      "GET /api/organizer/contests/c-1/clarifications": () => json(200, items),
      ...extra,
    });
  }

  it("answers a question for everyone with a standard answer", async () => {
    const calls = organizerServer([question()], { "POST /api/organizer/contests/c-1/clarifications/q-1/answer": () => json(204) });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/clarifications");

    expect(await screen.findByText("1 waiting for an answer, 0 answered or closed. Refreshes every 30 seconds.")).toBeTruthy();
    const waiting = screen.getByRole("article");
    expect(waiting.textContent).toContain("Anika Rahman");
    await user.click(within(waiting).getByRole("button", { name: "No." }));
    await user.click(within(waiting).getByLabelText("All participants (the asker's name stays hidden)"));
    await user.click(within(waiting).getByRole("button", { name: "Send answer" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "POST" && call.path.endsWith("/answer"))?.body).toEqual({ answer: "No.", audience: "AllParticipants" }),
    );
    expect(calls.filter((call) => call.path === "/api/organizer/contests/c-1/clarifications" && call.method === "GET").length).toBe(2);
  });

  it("closes a question only after confirming and posts announcements", async () => {
    const calls = organizerServer([question({ question: "Share hidden tests?" })], {
      "POST /api/organizer/contests/c-1/clarifications/q-1/dismiss": () => json(204),
      "POST /api/organizer/contests/c-1/announcements": () => json(201, { id: "a-2" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/clarifications");

    await user.click(await screen.findByRole("button", { name: "Close without answering" }));
    expect(calls.some((call) => call.path.endsWith("/dismiss"))).toBe(false);
    await user.click(screen.getByRole("button", { name: "Close question" }));
    await waitFor(() => expect(calls.some((call) => call.method === "POST" && call.path.endsWith("/dismiss"))).toBe(true));

    await user.selectOptions(screen.getByLabelText("Subject"), "p-1");
    await user.type(screen.getByLabelText("Announcement"), "Sample 2 has been corrected.");
    await user.click(screen.getByRole("button", { name: "Post announcement" }));

    expect(await screen.findByText("Announcement posted.")).toBeTruthy();
    expect(calls.find((call) => call.path.endsWith("/announcements"))?.body).toEqual({ problemId: "p-1", text: "Sample 2 has been corrected." });
  });
});
