import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { practiceLibraryId } from "./practiceApi";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";

const base = { timeLimitMs: 2000, memoryLimitKb: 262144, finalizedAt: "2026-11-28T09:00:00Z", difficulty: null, tags: [], acceptedSubmissions: 0, judgedSubmissions: 0 };

const forStudent = [
  { ...base, id: "p-1", contestId: practiceLibraryId, contestTitle: "Practice library", label: "P1", title: "Sum of Two", difficulty: "Easy", tags: ["Math", "Implementation"], acceptedSubmissions: 2, judgedSubmissions: 3, solved: true, attempts: 2 },
  { ...base, id: "p-2", contestId: practiceLibraryId, contestTitle: "Practice library", label: "P2", title: "Segment Max", difficulty: "Hard", tags: ["DataStructures"], acceptedSubmissions: 1, judgedSubmissions: 8, solved: false, attempts: 3 },
  { ...base, id: "p-3", contestId: practiceLibraryId, contestTitle: "Practice library", label: "P3", title: "Graph Walk", solved: false, attempts: 0 },
];

const anonymous = forStudent.map((problem) => ({ ...problem, solved: null, attempts: null }));

function rows() {
  return within(screen.getByRole("table", { name: "Gym problems" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent));
}

describe("practice problems", () => {
  it("lists Gym problems with the student's own status", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    const user = userEvent.setup();
    renderApp("/");

    await user.click(within(await screen.findByRole("navigation", { name: "Main" })).getByRole("link", { name: "Gym" }));

    await screen.findByRole("table", { name: "Gym problems" });
    expect(within(screen.getByRole("table", { name: "Gym problems" })).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Problem",
      "Difficulty",
      "Tags",
      "Acceptance",
      "Your status",
    ]);
    expect(rows()).toEqual([
      ["Sum of Two", "Easy", "MathImplementation", "66.7%", "Solved"],
      ["Segment Max", "Hard", "Data structures", "12.5%", "3 tries"],
      ["Graph Walk", "–", "–", "–", "Not attempted"],
    ]);
    expect(screen.getByRole("table", { name: "Gym problems" }).querySelector("[class*=\"bg-balloon-\"]")).toBeNull();
    expect(screen.getByText(/You've solved 1 of 3\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Sum of Two/ }).getAttribute("href")).toBe(`/contests/${practiceLibraryId}/problems/p-1`);
  });

  it("filters by status, difficulty, tag and search text", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    const user = userEvent.setup();
    renderApp("/gym");

    await screen.findByRole("table", { name: "Gym problems" });
    await user.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "Unsolved" }));
    expect(rows().map((row) => row[0])).toEqual(["Segment Max", "Graph Walk"]);

    expect(screen.queryByLabelText("Source")).toBeNull();
    await user.type(screen.getByLabelText("Search by problem title"), "segment");
    expect(rows().map((row) => row[0])).toEqual(["Segment Max"]);

    await user.clear(screen.getByLabelText("Search by problem title"));
    await user.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "All" }));
    await user.selectOptions(screen.getByLabelText("Difficulty"), "Easy");
    expect(rows().map((row) => row[0])).toEqual(["Sum of Two"]);
    await user.selectOptions(screen.getByLabelText("Difficulty"), "");
    await user.selectOptions(screen.getByLabelText("Tag"), "DataStructures");
    expect(rows().map((row) => row[0])).toEqual(["Segment Max"]);
    expect([...(screen.getByLabelText("Tag") as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["All tags", "Math", "Implementation", "Data structures"]);

    await user.type(screen.getByLabelText("Search by problem title"), "zzz");
    expect(screen.getByText("No problems match these filters.")).toBeTruthy();
  });

  it("asks visitors to sign in and hides personal status", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/practice/problems": () => json(200, anonymous) });
    renderApp("/gym");

    await screen.findByRole("table", { name: "Gym problems" });
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
    expect(screen.queryByRole("columnheader", { name: "Your status" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter by status" })).toBeNull();
  });

  it("links organizers to the organizer problem page and lets them add Gym problems", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, organizer), "GET /api/practice/problems": () => json(200, anonymous) });
    renderApp("/gym");

    expect((await screen.findByRole("link", { name: /Sum of Two/ })).getAttribute("href")).toBe("/organizer/gym/problems/p-1");
    expect(screen.getByRole("link", { name: "Add Gym problem" }).getAttribute("href")).toBe("/organizer/gym/problems/new/internal");
    expect(screen.queryByText("Practice library")).toBeNull();
  });

  it("offers adding practice problems only to organizers", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, forStudent) });
    renderApp("/gym");

    await screen.findByRole("table", { name: "Gym problems" });
    expect(screen.queryByRole("link", { name: "Add Gym problem" })).toBeNull();
  });

  it("explains an empty library", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/practice/problems": () => json(200, []) });
    renderApp("/gym");

    expect(await screen.findByText("No Gym problems yet. Check back soon.")).toBeTruthy();
  });
});
