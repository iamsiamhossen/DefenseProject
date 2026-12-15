import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ContestDetails } from "../contests/contestsApi";
import { studentsCsv } from "../organizer/studentsCsv";
import { installFakeServer, json, organizer, renderApp, student } from "../test/fakeServer";
import type { StudentList, StudentProfile } from "./studentsApi";

const list: StudentList = {
  students: [
    { id: "u-2", fullName: "Bashir Ahmed", studentId: "022115002", batch: "53", department: "EEE", approvalStatus: "Pending", isDisabled: false, lockedUntil: null },
    { id: "u-1", fullName: "Anika Rahman", studentId: "022115001", batch: "52", department: "CSE", approvalStatus: "Approved", isDisabled: true, lockedUntil: null },
  ],
  batches: ["52", "53"],
  pending: 1,
  approved: 1,
  rejected: 0,
};

const profile = (overrides: Partial<StudentProfile> = {}): StudentProfile => ({
  id: "u-2",
  fullName: "Bashir Ahmed",
  studentId: "022115002",
  batch: "53",
  department: "EEE",
  approvalStatus: "Pending",
  approvalReason: null,
  approvalChangedAt: null,
  disabledAt: null,
  stats: { contestsParticipated: 2, problemsSolved: 5, teamProblemsSolved: 2, totalSubmissions: 12, judgedSubmissions: 8, acceptedSubmissions: 6 },
  recentContests: [
    {
      contestId: "c-1",
      title: "KYAU Monthly 12",
      mode: "Team",
      phase: "Finalized",
      startsAt: "2030-01-06T03:00:00Z",
      endsAt: "2030-01-06T08:00:00Z",
      registeredAt: "2030-01-02T03:00:00Z",
      status: "Active",
      team: { name: "Null Pointers", members: ["Bashir Ahmed", "Anika Rahman"] },
      result: { rank: 3, participants: 40, solvedCount: 4, totalPenalty: 312 },
    },
    {
      contestId: "c-2",
      title: "Weekly Practice",
      mode: "Individual",
      phase: "Running",
      startsAt: "2030-02-01T03:00:00Z",
      endsAt: "2030-02-01T06:00:00Z",
      registeredAt: "2030-01-30T03:00:00Z",
      status: "Active",
      team: null,
      result: null,
    },
  ],
  ...overrides,
});

describe("organizer students", () => {
  it("lists students with status counts and filters by status, batch and search", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students": () => json(200, list),
      "GET /api/organizer/students?status=Pending": () => json(200, { ...list, students: [list.students[0]] }),
      "GET /api/organizer/students?batch=53&status=Pending": () => json(200, { ...list, students: [list.students[0]] }),
      "GET /api/organizer/students?search=022115002&batch=53&status=Pending": () => json(200, { ...list, students: [list.students[0]] }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students");

    const table = await screen.findByRole("table", { name: "Student accounts, pending approval first" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["", "Bashir Ahmed", "022115002", "53", "EEE", "Pending approval"],
      ["", "Anika Rahman", "022115001", "52", "CSE", "ApprovedDisabled"],
    ]);
    expect(within(rows[0]!).getByRole("checkbox", { name: "Select Bashir Ahmed" })).toBeTruthy();
    expect(within(rows[1]!).queryByRole("checkbox")).toBeNull();
    expect(within(rows[0]!).getByRole("link", { name: "Bashir Ahmed" }).getAttribute("href")).toBe("/organizer/students/u-2");
    expect(screen.getByRole("button", { name: "All (2)" }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Pending (1)" }));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(2));
    await user.selectOptions(screen.getByLabelText("Batch"), "53");
    await user.type(screen.getByLabelText("Search by student ID or name"), "022115002");

    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/organizer/students?search=022115002&batch=53&status=Pending"));
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it("approves several selected students at once and reports the ones that fail", async () => {
    const pendingList: StudentList = {
      ...list,
      students: [
        { id: "u-2", fullName: "Bashir Ahmed", studentId: "022115002", batch: "53", department: "EEE", approvalStatus: "Pending", isDisabled: false, lockedUntil: null },
        { id: "u-3", fullName: "Chandni Das", studentId: "022115003", batch: "53", department: "CSE", approvalStatus: "Pending", isDisabled: false, lockedUntil: null },
        { id: "u-4", fullName: "Dipto Roy", studentId: "022115004", batch: "52", department: "CSE", approvalStatus: "Rejected", isDisabled: false, lockedUntil: null },
        { id: "u-1", fullName: "Anika Rahman", studentId: "022115001", batch: "52", department: "CSE", approvalStatus: "Approved", isDisabled: false, lockedUntil: null },
      ],
      pending: 2,
      rejected: 1,
    };
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students": () => json(200, pendingList),
      "POST /api/organizer/students/u-2/approve": () => json(200, profile({ approvalStatus: "Approved" })),
      "POST /api/organizer/students/u-3/approve": () => json(400, { title: "Bad request", detail: "This account is disabled." }),
      "POST /api/organizer/students/u-4/approve": () => json(200, profile({ id: "u-4", approvalStatus: "Approved" })),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students");

    await user.click(await screen.findByRole("checkbox", { name: "Select all students waiting for approval" }));
    const bar = screen.getByRole("region", { name: "Bulk actions" });
    expect(within(bar).getByText("3 students selected")).toBeTruthy();
    await user.click(within(bar).getByRole("button", { name: "Approve selected" }));

    expect(await screen.findByText("1 student was not approved:")).toBeTruthy();
    expect(screen.getByText("Chandni Das: This account is disabled.")).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      "/api/organizer/students/u-2/approve",
      "/api/organizer/students/u-3/approve",
      "/api/organizer/students/u-4/approve",
    ]);
    expect(calls.filter((call) => call.method === "GET" && call.path === "/api/organizer/students").length).toBeGreaterThan(1);
  });

  it("shows when a student is locked out and unlocks the account without touching the password", async () => {
    let locked = true;
    const lockedList = (): StudentList => ({
      ...list,
      students: [{ ...list.students[0]!, lockedUntil: locked ? "2030-01-03T03:15:00Z" : null }, list.students[1]!],
    });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students": () => json(200, lockedList()),
      "POST /api/organizer/students/u-2/unlock": () => {
        locked = false;
        return json(200, profile());
      },
    });
    const user = userEvent.setup();
    renderApp("/organizer/students");

    const row = (await screen.findByRole("link", { name: "Bashir Ahmed" })).closest("tr")!;
    expect(within(row).getByText(/^Locked until /)).toBeTruthy();
    expect(screen.getAllByText(/^Locked until /)).toHaveLength(1);
    await user.click(within(row).getByRole("button", { name: "Unlock Bashir Ahmed" }));

    await waitFor(() => expect(screen.queryByText(/^Locked until /)).toBeNull());
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual(["/api/organizer/students/u-2/unlock"]);
  });

  it("explains why an unlock failed", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students": () => json(200, { ...list, students: [{ ...list.students[0]!, lockedUntil: "2030-01-03T03:15:00Z" }] }),
      "POST /api/organizer/students/u-2/unlock": () => json(400, { title: "Bad request", detail: "This account is not locked." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students");

    await user.click(await screen.findByRole("button", { name: "Unlock Bashir Ahmed" }));

    expect((await screen.findByRole("alert")).textContent).toBe("This account is not locked.");
  });

  it("exports the shown students as CSV that spreadsheets can't run as formulas", () => {
    const csv = studentsCsv([
      { id: "u-2", fullName: "Bashir Ahmed", studentId: "022115002", batch: "53", department: "EEE", approvalStatus: "Pending", isDisabled: false, lockedUntil: null },
      { id: "u-5", fullName: "=HYPERLINK(\"x\")", studentId: null, batch: null, department: "CSE, Evening", approvalStatus: "Approved", isDisabled: true, lockedUntil: null },
    ]);
    expect(csv).toBe(
      "Name,Student ID,Batch,Department,Status,Disabled\r\n" +
        "Bashir Ahmed,022115002,53,EEE,Pending,No\r\n" +
        '"\'=HYPERLINK(""x"")",,,"CSE, Evening",Approved,Yes\r\n',
    );
  });

  it("approves a pending student", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile()),
      "POST /api/organizer/students/u-2/approve": () => json(200, profile({ approvalStatus: "Approved", approvalChangedAt: "2030-01-03T03:00:00Z" })),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students/u-2");

    expect(await screen.findByRole("heading", { level: 1, name: "Bashir Ahmed" })).toBeTruthy();
    expect(screen.getByText("Pending approval")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Change password" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Approve" }));

    expect(await screen.findByText("Approved", { selector: "span" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual(["/api/organizer/students/u-2/approve"]);
  });

  it("requires a reason to reject and shows it", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile()),
      "POST /api/organizer/students/u-2/reject": () => json(200, profile({ approvalStatus: "Rejected", approvalReason: "Student ID belongs to someone else." })),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students/u-2");

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reject account" }));
    expect(screen.getByText("Enter the reason. The student sees it.")).toBeTruthy();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Reason"), "  Student ID belongs to someone else. ");
    await user.click(screen.getByRole("button", { name: "Reject account" }));

    expect(await screen.findByText("Student ID belongs to someone else.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ reason: "Student ID belongs to someone else." });
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("shows the profile statistics and recent contests, and sets a temporary password", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile({ approvalStatus: "Approved" })),
      "POST /api/organizer/students/u-2/temporary-password": () => json(200, { password: "Tmp7kQ2mXp" }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students/u-2");

    const stats = within(await screen.findByRole("region", { name: "Statistics" }));
    expect(stats.getByText("Contests participated").nextSibling?.textContent).toBe("2");
    expect(stats.getByText("Problems solved").nextSibling?.textContent).toBe("5");
    expect(stats.getByText("Plus 2 solved by teammates")).toBeTruthy();
    expect(stats.getByText("Total submissions").nextSibling?.textContent).toBe("12");
    expect(stats.getByText("Acceptance rate").nextSibling?.textContent).toBe("75%");
    expect(stats.getByText("6 of 8 judged")).toBeTruthy();

    const recent = within(screen.getByRole("table", { name: "Recent contests with rank and participation type" })).getAllByRole("row").slice(1);
    expect(recent.map((row) => within(row).getAllByRole("cell").slice(1).map((cell) => cell.textContent))).toEqual([
      ["TeamNull Pointers", "4", "3 / 40"],
      ["Individual", "–", "In progress"],
    ]);

    await user.click(screen.getByRole("button", { name: "Set temporary password" }));
    await user.click(screen.getByRole("button", { name: "Yes, set temporary password" }));
    expect(((await screen.findByLabelText("Temporary password")) as HTMLInputElement).value).toBe("Tmp7kQ2mXp");
    expect(screen.getByRole("button", { name: "Copy password" })).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Students" }).getAttribute("href")).toBe("/organizer/students");
  });
});

describe("organizer account controls", () => {
  it("corrects the student ID and reports a duplicate", async () => {
    let attempt = 0;
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile({ approvalStatus: "Approved" })),
      "POST /api/organizer/students/u-2/student-id": () =>
        ++attempt === 1
          ? json(400, { status: 400, title: "The request violates a business rule.", detail: "Another account already uses this student ID." })
          : json(200, profile({ approvalStatus: "Approved", studentId: "022115020" })),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students/u-2");

    const field = (await screen.findByRole("textbox", { name: "Student ID" })) as HTMLInputElement;
    expect(field.value).toBe("022115002");
    expect((screen.getByRole("button", { name: "Save student ID" }) as HTMLButtonElement).disabled).toBe(true);

    await user.clear(field);
    await user.type(field, "221-15-001");
    await user.click(screen.getByRole("button", { name: "Save student ID" }));
    expect(await screen.findByText("Enter the student ID using digits only.")).toBeTruthy();

    await user.clear(field);
    await user.type(field, "022115001");
    await user.click(screen.getByRole("button", { name: "Save student ID" }));
    expect(await screen.findByText("Another account already uses this student ID.")).toBeTruthy();

    await user.clear(field);
    await user.type(field, " 022115020 ");
    await user.click(screen.getByRole("button", { name: "Save student ID" }));

    await waitFor(() => expect(screen.getAllByText("022115020").length).toBeGreaterThan(0));
    expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([{ studentId: "022115001" }, { studentId: "022115020" }]);
  });

  it("disables after confirmation and enables again", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile({ approvalStatus: "Approved" })),
      "POST /api/organizer/students/u-2/disable": () => json(200, profile({ approvalStatus: "Approved", disabledAt: "2030-01-03T03:00:00Z" })),
      "POST /api/organizer/students/u-2/enable": () => json(200, profile({ approvalStatus: "Approved" })),
    });
    const user = userEvent.setup();
    renderApp("/organizer/students/u-2");

    await user.click(await screen.findByRole("button", { name: "Disable account" }));
    expect(screen.getByText("Disable Bashir Ahmed's account?")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Disable account" }));

    expect(await screen.findByText("Disabled", { selector: "span" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Enable account" }));

    await waitFor(() => expect(screen.queryByText("Disabled", { selector: "span" })).toBeNull());
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      "/api/organizer/students/u-2/disable",
      "/api/organizer/students/u-2/enable",
    ]);
  });

  it("permanently deletes a rejected student after confirmation and returns to the list", async () => {
    const rejected = profile({ approvalStatus: "Rejected", approvalReason: "Not a KYAU student." });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, rejected),
      "DELETE /api/organizer/students/u-2": () => new Response(null, { status: 204 }),
      "GET /api/organizer/students": () => json(200, { ...list, students: [list.students[1]], pending: 0 }),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/students/u-2");

    await user.click(await screen.findByRole("button", { name: "Delete account…" }));
    expect(screen.getByText("Permanently delete Bashir Ahmed's account? This can't be undone.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Keep account" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Delete account…" }));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));

    expect(await screen.findByText("Bashir Ahmed's account was deleted.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/students");
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual(["/api/organizer/students/u-2"]);
  });

  it("explains when a rejected student can't be deleted", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile({ approvalStatus: "Rejected", approvalReason: "Not a KYAU student." })),
      "DELETE /api/organizer/students/u-2": () =>
        json(400, {
          status: 400,
          title: "The request violates a business rule.",
          detail: "This student has contest registrations or submissions, so the account can't be deleted. Disable it instead.",
        }),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/students/u-2");

    await user.click(await screen.findByRole("button", { name: "Delete account…" }));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));

    expect(await screen.findByText("This student has contest registrations or submissions, so the account can't be deleted. Disable it instead.")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/students/u-2");
  });

  it("offers deletion only for rejected students", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/students/u-2": () => json(200, profile({ approvalStatus: "Approved" })),
    });
    renderApp("/organizer/students/u-2");

    expect(await screen.findByRole("button", { name: "Disable account" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete account…" })).toBeNull();
  });
});

describe("student profile and approval", () => {
  const contest: ContestDetails = {
    id: "c-9",
    title: "Spring Contest",
    description: "",
    rules: "",
    mode: "Individual",
    phase: "Published",
    registrationOpensAt: "2030-01-01T03:00:00Z",
    registrationClosesAt: "2030-01-05T03:00:00Z",
    startsAt: "2030-01-06T03:00:00Z",
    durationMinutes: 300,
    endsAt: "2030-01-06T08:00:00Z",
    freezeAt: null,
    isRegistrationOpen: true,
  };

  it("shows a pending student their status and profile", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, { ...student, approvalStatus: "Pending" }),
      "GET /api/me/profile": () => json(200, profile({ stats: { contestsParticipated: 0, problemsSolved: 0, teamProblemsSolved: 0, totalSubmissions: 0, judgedSubmissions: 0, acceptedSubmissions: 0 }, recentContests: [] })),
    });
    renderApp("/account");

    expect(await screen.findByText("Waiting for organizer approval")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Bashir Ahmed" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Statistics" })).getByText("Acceptance rate").nextSibling?.textContent).toBe("–");
    expect(screen.getByText("No contests yet. Contests appear here once they start.")).toBeTruthy();
  });

  it("shows a rejected student the reason", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, { ...student, approvalStatus: "Rejected", approvalReason: "Student ID belongs to someone else." }),
      "GET /api/me/profile": () => json(200, profile({ approvalStatus: "Rejected", approvalReason: "Student ID belongs to someone else." })),
    });
    renderApp("/account");

    expect((await screen.findByRole("alert")).textContent).toContain("Student ID belongs to someone else.");
  });

  it("lets a student change their password with the current one on their account page", async () => {
    let attempt = 0;
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/me/profile": () => json(200, profile()),
      "POST /api/auth/change-password": () =>
        ++attempt === 1
          ? json(400, { title: "One or more validation errors occurred.", errors: { CurrentPassword: ["The current password is incorrect."] } })
          : json(204),
    });
    const user = userEvent.setup();
    renderApp("/account");

    const section = within(await screen.findByRole("region", { name: "Password" }));
    const form = within(section.getByRole("form", { name: "Change password" }));
    await user.type(form.getByLabelText("Current password"), "Wrong2026x");
    await user.type(form.getByLabelText("New password"), "NewPass2026");
    await user.type(form.getByLabelText("Confirm new password"), "NewPass2026");
    await user.click(form.getByRole("button", { name: "Change password" }));
    expect(await form.findByText("The current password is incorrect.")).toBeTruthy();

    await user.clear(form.getByLabelText("Current password"));
    await user.type(form.getByLabelText("Current password"), "OldPass2025");
    await user.click(form.getByRole("button", { name: "Change password" }));
    expect(await form.findByText("Password changed. Other devices signed in to this account are signed out within a minute.")).toBeTruthy();
    expect(calls.filter((call) => call.path === "/api/auth/change-password").at(-1)?.body).toEqual({ currentPassword: "OldPass2025", newPassword: "NewPass2026" });
  });

  it("replaces contest registration with the approval notice", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, { ...student, approvalStatus: "Pending" }),
      "GET /api/contests/c-9": () => json(200, contest),
    });
    renderApp("/contests/c-9");

    expect(await screen.findByText("Waiting for organizer approval")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
    expect(screen.getByRole("link", { name: "View your profile" }).getAttribute("href")).toBe("/account");
  });
});
