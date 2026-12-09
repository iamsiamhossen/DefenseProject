import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { practiceLibraryId } from "./practiceApi";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";

const base = { timeLimitMs: 2000, memoryLimitKb: 262144, finalizedAt: "2026-11-28T09:00:00Z", difficulty: null, tags: [], acceptedSubmissions: 0, judgedSubmissions: 0 };

const forStudent = [
  { ...base, id: "p-1", contestId: "c-1", contestTitle: "Monthly 12", label: "A", title: "Sum of Two", difficulty: "Easy", tags: ["Math", "Implementation"], acceptedSubmissions: 2, judgedSubmissions: 3, solved: true, attempts: 2 },
  { ...base, id: "p-2", contestId: "c-1", contestTitle: "Monthly 12", label: "B", title: "Segment Max", difficulty: "Hard", tags: ["DataStructures"], acceptedSubmissions: 1, judgedSubmissions: 8, solved: false, attempts: 3 },
  { ...base, id: "p-3", contestId: "c-2", contestTitle: "Monthly 11", label: "A", title: "Graph Walk", solved: false, attempts: 0 },
];

const anonymous = forStudent.map((problem) => ({ ...problem, solved: null, attempts: null }));

function rows() {
  return within(screen.getByRole("table", { name: "Practice problems" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent));
}

describe("practice problems", () => {
  it("lists finalized contest problems with the student's own status", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    const user = userEvent.setup();
    renderApp("/");

    await user.click(within(await screen.findByRole("navigation", { name: "Main" })).getByRole("link", { name: "Practice" }));

    await screen.findByRole("table", { name: "Practice problems" });
    expect(within(screen.getByRole("table", { name: "Practice problems" })).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Problem",
      "Difficulty",
      "Tags",
      "Acceptance",
      "Your status",
    ]);
    expect(rows()).toEqual([
      ["Sum of TwoMonthly 12", "Easy", "MathImplementation", "66.7%", "Solved"],
      ["Segment MaxMonthly 12", "Hard", "Data structures", "12.5%", "3 tries"],
      ["Graph WalkMonthly 11", "–", "–", "–", "Not attempted"],
    ]);
    expect(screen.getByRole("table", { name: "Practice problems" }).querySelector("[class*=\"bg-balloon-\"]")).toBeNull();
    expect(screen.getByText(/You've solved 1 of 3\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Sum of Two/ }).getAttribute("href")).toBe("/contests/c-1/problems/p-1");
  });

  it("filters by status, source and search text", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    const user = userEvent.setup();
    renderApp("/practice");

    await screen.findByRole("table", { name: "Practice problems" });
    await user.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "Unsolved" }));
    expect(rows().map((row) => row[0])).toEqual(["Segment MaxMonthly 12", "Graph WalkMonthly 11"]);

    await user.selectOptions(screen.getByLabelText("Source"), "c-2");
    expect(rows().map((row) => row[0])).toEqual(["Graph WalkMonthly 11"]);

    await user.selectOptions(screen.getByLabelText("Source"), "");
    await user.type(screen.getByLabelText("Search by problem or source"), "segment");
    expect(rows().map((row) => row[0])).toEqual(["Segment MaxMonthly 12"]);

    await user.clear(screen.getByLabelText("Search by problem or source"));
    await user.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "All" }));
    await user.selectOptions(screen.getByLabelText("Difficulty"), "Easy");
    expect(rows().map((row) => row[0])).toEqual(["Sum of TwoMonthly 12"]);
    await user.selectOptions(screen.getByLabelText("Difficulty"), "");
    await user.selectOptions(screen.getByLabelText("Tag"), "DataStructures");
    expect(rows().map((row) => row[0])).toEqual(["Segment MaxMonthly 12"]);
    expect([...(screen.getByLabelText("Tag") as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["All tags", "Math", "Implementation", "Data structures"]);

    await user.type(screen.getByLabelText("Search by problem or source"), "zzz");
    expect(screen.getByText("No problems match these filters.")).toBeTruthy();
  });

  it("asks visitors to sign in and hides personal status", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/practice/problems": () => json(200, anonymous) });
    renderApp("/practice");

    await screen.findByRole("table", { name: "Practice problems" });
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
    expect(screen.queryByRole("columnheader", { name: "Your status" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter by status" })).toBeNull();
  });

  it("links organizers to the organizer problem page and lets them add practice problems", async () => {
    const libraryProblem = { ...anonymous[2]!, id: "p-9", contestId: practiceLibraryId, contestTitle: "Practice library", label: "P1", title: "Even or Odd" };
    installFakeServer({ "GET /api/auth/me": () => json(200, organizer), "GET /api/practice/problems": () => json(200, [...anonymous, libraryProblem]) });
    renderApp("/practice");

    expect((await screen.findByRole("link", { name: /Sum of Two/ })).getAttribute("href")).toBe("/organizer/contests/c-1/problems/p-1");
    expect(screen.getByRole("link", { name: /Even or Odd/ }).getAttribute("href")).toBe("/organizer/practice/problems/p-9");
    expect(screen.getByRole("link", { name: "Add practice problem" }).getAttribute("href")).toBe("/organizer/practice/problems/new/internal");
  });

  it("offers adding practice problems only to organizers", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    renderApp("/practice");

    await screen.findByRole("table", { name: "Practice problems" });
    expect(screen.queryByRole("link", { name: "Add practice problem" })).toBeNull();
  });

  it("explains an empty library", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, []) });
    renderApp("/practice");

    expect(await screen.findByText("No practice problems yet. Check back soon.")).toBeTruthy();
  });
});
