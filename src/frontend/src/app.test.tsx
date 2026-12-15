import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Alert } from "./components/Alert";
import { RequireAuth } from "./auth/guards";
import { installFakeServer, json, organizer, organizerProfileRoutes, renderApp, student, unauthorized } from "./test/fakeServer";

describe("application shell", () => {
  it("offers sign-in and registration to anonymous visitors", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Account" });
    expect(within(nav).getByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create student account" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "Example standings" })).toBeTruthy();
  });

  it("shows the signed-in user's name in the header", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student) });

    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Account" });
    expect(within(nav).getByRole("button", { name: `Account menu for ${student.fullName}` })).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(nav).getByRole("button", { name: `Account menu for ${student.fullName}` }));
    expect(within(nav).getByRole("link", { name: /Anika Rahman/ }).getAttribute("href")).toBe("/account");
    expect(within(nav).getByRole("link", { name: "Account settings" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(within(nav).queryByRole("link", { name: "Account settings" })).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe(`Account menu for ${student.fullName}`);
  });

  it("shows a not-found page for unknown paths", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    renderApp("/does-not-exist");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  });
});

describe("navigation by role", () => {
  async function groupsFor(me: () => Response) {
    installFakeServer({ "GET /api/auth/me": me, "GET /api/organizer/contests": () => json(200, []) });
    renderApp("/");
    await screen.findByRole("navigation", { name: "Account" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    return within(nav)
      .getAllByRole("group")
      .map((group) => [group.getAttribute("aria-label"), within(group).getAllByRole("link").map((link) => `${link.textContent} ${link.getAttribute("href")}`)]);
  }

  it("shows visitors the competition pages first, then the club pages", async () => {
    expect(await groupsFor(unauthorized)).toEqual([
      ["Compete", ["Contests /contests", "Practice /practice", "Leaderboard /leaderboard"]],
      ["Club", ["Notices /notices", "Blog /blog"]],
    ]);
  });

  it("puts a student's own contests next to the contest list", async () => {
    expect(await groupsFor(() => json(200, student))).toEqual([
      ["Compete", ["Contests /contests", "My contests /my-contests", "Practice /practice", "Leaderboard /leaderboard"]],
      ["Club", ["Notices /notices", "Blog /blog"]],
    ]);
  });

  it("leads organizers with their tools and keeps the club site pages second", async () => {
    expect(await groupsFor(() => json(200, organizer))).toEqual([
      ["Organize", ["Dashboard /", "Contests /organizer/contests", "Students /organizer/students", "Judging /organizer/judging"]],
      ["Club site", ["Practice /practice", "Notices /notices", "Blog /blog", "Leaderboard /leaderboard"]],
    ]);
  });
});

describe("session check", () => {
  it("does not treat a server error as signed out", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(500, { title: "An error occurred while processing your request.", status: 500 }) });

    const router = renderApp("/account");

    expect((await screen.findByRole("alert")).textContent).toContain("We couldn't check your session");
    expect(router.state.location.pathname).toBe("/account");
    expect(screen.queryByRole("heading", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your account" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Account" })).toBeNull();
  });

  it("does not treat a network failure as signed out", async () => {
    installFakeServer({ "GET /api/auth/me": () => Promise.reject(new TypeError("Failed to fetch")) });

    const router = renderApp("/sign-in");

    expect((await screen.findByRole("alert")).textContent).toContain("Can't reach the server");
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(screen.queryByLabelText("Student ID or organizer email")).toBeNull();
  });

  it("checks the session again when asked to retry", async () => {
    let attempts = 0;
    installFakeServer({
      "GET /api/auth/me": () => (++attempts === 1 ? json(503, { title: "Service Unavailable", status: 503 }) : json(200, organizer)),
      ...organizerProfileRoutes,
    });
    const user = userEvent.setup();
    renderApp("/account");

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { level: 1, name: organizer.fullName })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(attempts).toBe(2);
  });

  it("treats only 401 as signed out", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    const router = renderApp("/account");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(screen.queryByText(/couldn't check your session/)).toBeNull();
  });
});

describe("protected routes", () => {
  it("sends anonymous visitors to sign in and returns them afterwards", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/login": () => json(200, organizer),
      ...organizerProfileRoutes,
    });
    const user = userEvent.setup();
    const router = renderApp("/account");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toBe("?returnTo=%2Faccount");

    await user.type(screen.getByLabelText("Student ID or organizer email"), organizer.email!);
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { level: 1, name: organizer.fullName })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/account");
    expect(screen.getByText(organizer.email!)).toBeTruthy();

    const login = calls.find((call) => call.path === "/api/auth/login");
    expect(login?.body).toEqual({ identifier: organizer.email, password: "Str0ng!Passw0rd" });
    expect(login?.headers["X-XSRF-TOKEN"]).toBe("token-1");
  });

  it("sends anonymous visitors from /organizer to sign in, then organizers to their dashboard", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/login": () => json(200, organizer),
      "GET /api/organizer/overview": () =>
        json(200, {
          pendingStudents: 0,
          openClarifications: [],
          judge: { serverTime: "2026-11-30T10:00:00Z", judge0Configured: true, pending: 0, processing: 0, awaitingRemoteVerdict: 0, failed: 0, oldestWaitingAt: null, lastJudgedAt: null },
        }),
      "GET /api/organizer/contests": () => json(200, []),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toBe("?returnTo=%2Forganizer");

    await user.type(screen.getByLabelText("Student ID or organizer email"), organizer.email!);
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Organizer dashboard" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/");
  });

  it("goes to the home page instead of a no-access page when the remembered page is for another role", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/login": () => json(200, student),
      "GET /api/contests": () => json(200, []),
      "GET /api/leaderboard": () => json(200, []),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.search).toBe("?returnTo=%2Forganizer%2Fcontests");
    await user.type(screen.getByLabelText("Student ID or organizer email"), student.studentId!);
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(screen.queryByRole("heading", { name: "You don't have access to this page" })).toBeNull();
  });

  it("ignores an external return address after sign-in", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student) });

    const router = renderApp("/sign-in?returnTo=%2F%2Fevil.example");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("explains who is signed in on a page for another role and offers to switch account", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "POST /api/auth/logout": () => json(204) });
    const user = userEvent.setup();

    const router = renderApp("/organizer", [
      { path: "/organizer", element: <RequireAuth role="Organizer"><p>Organizer tools</p></RequireAuth> },
      { path: "/sign-in", element: <p>Sign-in form</p> },
    ]);

    expect(await screen.findByRole("heading", { name: "You don't have access to this page" })).toBeTruthy();
    expect(screen.getByText(/This page is for organizers, and you're signed in as Anika Rahman, a student\./)).toBeTruthy();
    expect(screen.queryByText("Organizer tools")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Sign in with another account" }));

    expect(await screen.findByText("Sign-in form")).toBeTruthy();
    expect(router.state.location.search).toBe("?returnTo=%2Forganizer");
  });

  it("renders role-protected content for the matching role", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, organizer) });

    renderApp("/organizer", [{ path: "/organizer", element: <RequireAuth role="Organizer"><p>Organizer tools</p></RequireAuth> }]);

    expect(await screen.findByText("Organizer tools")).toBeTruthy();
  });
});

describe("sign in", () => {
  it("shows the server message when the credentials are rejected", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/login": () => json(401, { title: "Invalid student ID, email or password.", status: 401 }),
    });
    const user = userEvent.setup();
    const router = renderApp("/sign-in");

    await user.type(await screen.findByLabelText("Student ID or organizer email"), student.studentId!);
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid student ID, email or password.");
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("explains when the server cannot be reached", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });
    const user = userEvent.setup();
    renderApp("/sign-in");
    await screen.findByLabelText("Student ID or organizer email");
    installFakeServer({ "POST /api/auth/login": () => Promise.reject(new TypeError("Failed to fetch")) });

    await user.type(screen.getByLabelText("Student ID or organizer email"), student.studentId!);
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Can't reach the server");
  });

  it("signs out and uses a fresh antiforgery token for the next request", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/login": () => json(200, student),
      "POST /api/auth/logout": () => json(204),
    });
    const user = userEvent.setup();
    const router = renderApp("/sign-in");

    await user.type(await screen.findByLabelText("Student ID or organizer email"), student.studentId!);
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("heading", { level: 1, name: "From Wrong Answer to Accepted" });
    await user.click(await screen.findByRole("button", { name: `Account menu for ${student.fullName}` }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    const nav = await screen.findByRole("navigation", { name: "Account" });
    expect(await within(nav).findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/");
    const logout = calls.find((call) => call.path === "/api/auth/logout");
    expect(logout?.headers["X-XSRF-TOKEN"]).toBe("token-2");
  });
});

describe("registration", () => {
  it("creates the account and continues to sign in with the student ID filled in", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/register": () => json(201, { ...student, approvalStatus: "Pending" }),
    });
    const user = userEvent.setup();
    const router = renderApp("/register");

    await user.type(await screen.findByLabelText("Full name"), student.fullName);
    await user.type(screen.getByLabelText("Student ID"), student.studentId!);
    await user.type(screen.getByLabelText("Batch"), "52");
    await user.type(screen.getByLabelText("Department"), "CSE");
    await user.type(screen.getByLabelText("Password"), "Str0ng!Passw0rd");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect((await screen.findByRole("status")).textContent).toContain("an organizer approves new accounts");
    expect(router.state.location.pathname).toBe("/sign-in");
    expect((screen.getByLabelText("Student ID or organizer email") as HTMLInputElement).value).toBe(student.studentId);
    expect(calls.find((call) => call.path === "/api/auth/register")?.body).toEqual({
      fullName: student.fullName,
      studentId: student.studentId,
      batch: "52",
      department: "CSE",
      password: "Str0ng!Passw0rd",
    });
  });

  it("shows server validation errors next to the matching fields", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "POST /api/auth/register": () =>
        json(400, {
          title: "One or more validation errors occurred.",
          errors: {
            StudentId: ["An account with this student ID already exists."],
            Password: ["Passwords must have at least one digit ('0'-'9')."],
          },
        }),
    });
    const user = userEvent.setup();
    renderApp("/register");

    await user.click(await screen.findByRole("button", { name: "Create account" }));

    const studentId = await screen.findByLabelText("Student ID");
    await waitFor(() => expect(studentId.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByText("An account with this student ID already exists.")).toBeTruthy();
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Batch").getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("accepts only digits in the student ID and batch before sending", async () => {
    const calls = installFakeServer({ "GET /api/auth/me": unauthorized });
    const user = userEvent.setup();
    renderApp("/register");

    await user.type(await screen.findByLabelText("Student ID"), "221-15-001");
    await user.type(screen.getByLabelText("Batch"), "14th");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Enter your student ID using digits only.")).toBeTruthy();
    expect(screen.getByText("Enter your batch using digits only.")).toBeTruthy();
    expect(screen.getByLabelText("Student ID").getAttribute("inputmode")).toBe("numeric");
    expect(screen.getByLabelText("Batch").getAttribute("inputmode")).toBe("numeric");
    expect(calls.some((call) => call.path === "/api/auth/register")).toBe(false);
  });

  it("keeps the recorded field limits on the inputs", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    renderApp("/register");

    expect((await screen.findByLabelText("Full name")).getAttribute("maxlength")).toBe("200");
    expect(screen.getByLabelText("Student ID").getAttribute("maxlength")).toBe("50");
    expect(screen.getByLabelText("Batch").getAttribute("maxlength")).toBe("50");
    expect(screen.getByLabelText("Department").getAttribute("maxlength")).toBe("100");
    expect(screen.getByLabelText("Password").getAttribute("maxlength")).toBe("15");
  });

  it("describes the password policy", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    renderApp("/register");

    const password = await screen.findByLabelText("Password");
    const hintId = password.getAttribute("aria-describedby");
    expect(document.getElementById(hintId!)?.textContent).toBe(
      "Use 8 to 15 characters with at least one uppercase letter, one lowercase letter and one digit.",
    );
  });

  it("does not limit the sign-in password so older accounts keep working", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });

    renderApp("/sign-in");

    expect((await screen.findByLabelText("Password")).getAttribute("maxlength")).toBeNull();
  });
});

describe("scrolling", () => {
  it("opens every new page at the top", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => json(200, []) });
    const user = userEvent.setup();
    renderApp("/");

    await user.click(within(await screen.findByRole("navigation", { name: "Main" })).getByRole("link", { name: "Contests" }));

    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 0));
  });

  it("offers a back-to-top button once the page is scrolled down", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => json(200, []) });
    const user = userEvent.setup();
    renderApp("/contests");

    const button = await screen.findByTitle("Back to top");
    expect(button.getAttribute("aria-hidden")).toBe("true");

    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    window.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(button.getAttribute("aria-hidden")).toBe("false"));

    await user.click(screen.getByRole("button", { name: "Back to top" }));
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("brings an error message into view when it appears", () => {
    render(<Alert tone="error">Saving failed.</Alert>);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
  });

  it("leaves success and notice messages where they are", () => {
    render(<Alert tone="success">Saved.</Alert>);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });
});
