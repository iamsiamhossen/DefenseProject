import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";
import { formatDateTime } from "./contestFormat";
import type { ContestDetails, ContestListItem } from "./contestsApi";

const base: ContestDetails = {
  id: "c-1",
  title: "KYAU Monthly Contest 12",
  description: "Bring your student ID.",
  rules: "",
  mode: "Team",
  phase: "Published",
  registrationOpensAt: "2030-01-01T03:00:00Z",
  registrationClosesAt: "2030-01-05T03:00:00Z",
  startsAt: "2030-01-06T03:00:00Z",
  durationMinutes: 300,
  endsAt: "2030-01-06T08:00:00Z",
  freezeAt: "2030-01-06T07:00:00Z",
  isRegistrationOpen: false,
};

const contest = (overrides: Partial<ContestDetails>): ContestDetails => ({ ...base, ...overrides });

describe("public contests", () => {
  const listItem = (overrides: Partial<ContestListItem>): ContestListItem => ({ ...base, problemCount: 5, participantCount: 12, ...overrides });

  it("opens on running contests and shows counts, schedule and scoreboard links", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () =>
        json(200, [
          listItem({ id: "u", title: "Upcoming Cup", phase: "Published" }),
          listItem({ id: "r", title: "Running Cup", phase: "Running", participantCount: 1 }),
          listItem({ id: "p", title: "Past Cup", phase: "Finalized", mode: "Individual" }),
        ]),
    });

    renderApp("/contests");

    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
      ["Running (1)", "true"],
      ["Upcoming (1)", "false"],
      ["Past (1)", "false"],
    ]);
    const table = within(screen.getByRole("tabpanel")).getByRole("table", { name: "Running contests" });
    const cells = within(within(table).getAllByRole("row")[1]!).getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells[1]).toBe("Running");
    expect(cells.slice(3, 6)).toEqual(["5 h", "5", "1 team"]);
    expect(within(table).getByRole("link", { name: "Running Cup" }).getAttribute("href")).toBe("/contests/r/problems");
    expect(within(table).getByRole("link", { name: "Scoreboard" }).getAttribute("href")).toBe("/contests/r/scoreboard");
  });

  it("switches tabs with the mouse or arrow keys and remembers the tab in the address", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () =>
        json(200, [listItem({ id: "u", title: "Upcoming Cup", phase: "Published" }), listItem({ id: "p", title: "Past Cup", phase: "Finalized", mode: "Individual" })]),
    });
    const user = userEvent.setup();
    const router = renderApp("/contests");

    expect((await screen.findByRole("tab", { selected: true })).textContent).toBe("Upcoming (1)");
    expect(within(screen.getByRole("tabpanel")).getByText("Upcoming Cup")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Past (1)" }));
    expect(router.state.location.search).toBe("?tab=past");
    const past = within(screen.getByRole("tabpanel"));
    expect(past.getByText("12 students")).toBeTruthy();
    expect(past.getByRole("link", { name: "Final standings" }).getAttribute("href")).toBe("/contests/p/scoreboard");

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Running (0)");
    expect(document.activeElement).toBe(screen.getByRole("tab", { selected: true }));
    expect(screen.getByText("No contest is running right now.")).toBeTruthy();
  });

  it("searches contest titles within the selected tab", async () => {
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () =>
        json(200, [listItem({ id: "a", title: "KYAU Monthly 12" }), listItem({ id: "b", title: "Freshers Cup" })]),
    });
    const user = userEvent.setup();
    const router = renderApp("/contests");

    await user.type(await screen.findByLabelText("Search contests"), "fresh");

    const panel = within(screen.getByRole("tabpanel"));
    expect(panel.getByText("Freshers Cup")).toBeTruthy();
    expect(panel.queryByText("KYAU Monthly 12")).toBeNull();
    expect(router.state.location.search).toBe("?q=fresh");

    await user.clear(screen.getByLabelText("Search contests"));
    await user.type(screen.getByLabelText("Search contests"), "zzz");
    expect(panel.getByText("No upcoming contests match “zzz”.")).toBeTruthy();
  });

  it("explains when nothing has been published", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => json(200, []) });

    renderApp("/contests");

    expect(await screen.findByText(/No contests have been published yet/)).toBeTruthy();
  });

  it("offers a retry when the list fails to load", async () => {
    let attempts = 0;
    installFakeServer({
      "GET /api/auth/me": unauthorized,
      "GET /api/contests": () => (++attempts === 1 ? json(503, { title: "Service Unavailable" }) : json(200, [contest({})])),
    });
    const user = userEvent.setup();
    renderApp("/contests");

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText(base.title)).toBeTruthy();
  });

  it("shows contest details with the schedule", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests/c-1": () => json(200, base) });

    renderApp("/contests/c-1");

    expect(await screen.findByRole("heading", { name: base.title })).toBeTruthy();
    expect(screen.getByText("Bring your student ID.")).toBeTruthy();
    expect(screen.getByText("Teams of 1–3")).toBeTruthy();
    expect(screen.getByText("5 h")).toBeTruthy();
    expect(screen.getAllByText("Upcoming").length).toBeGreaterThan(0);
    expect(screen.getByText(/Times are shown in your time zone/)).toBeTruthy();
  });

  it("shows a not-found page for unknown or unpublished contests", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests/missing": () => json(404, { title: "Not Found", status: 404 }) });

    renderApp("/contests/missing");

    expect(await screen.findByRole("heading", { name: "Contest not found" })).toBeTruthy();
  });
});

describe("organizer contests", () => {
  it("shows the management link only to organizers", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student) });

    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await screen.findByRole("navigation", { name: "Account" });
    expect(within(nav).queryByRole("link", { name: "Manage contests" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "Contests" })).toBeTruthy();
  });

  it("keeps students out of contest management", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student) });

    renderApp("/organizer/contests/new");

    expect(await screen.findByRole("heading", { name: "You don't have access to this page" })).toBeTruthy();
  });

  it("creates a draft with UTC times and opens it", async () => {
    const created = contest({ id: "new-1", phase: "Draft", title: "Weekly Practice", freezeAt: null });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "POST /api/organizer/contests": () => json(201, { contest: created, problemCount: 0 }),
      "GET /api/organizer/contests/new-1": () => json(200, { contest: created, problemCount: 0 }),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests/new");

    await user.type(await screen.findByLabelText("Title"), "Weekly Practice");
    await user.click(screen.getByLabelText("Teams of 1–3"));
    fireEvent.change(screen.getByLabelText("Registration opens"), { target: { value: "2030-01-01T09:00" } });
    fireEvent.change(screen.getByLabelText("Registration closes"), { target: { value: "2030-01-05T09:00" } });
    fireEvent.change(screen.getByLabelText("Contest starts"), { target: { value: "2030-01-06T09:00" } });
    await user.clear(screen.getByLabelText("Duration (minutes)"));
    await user.type(screen.getByLabelText("Duration (minutes)"), "180");
    expect(screen.getByText("Standard rules").closest("details")?.textContent).toContain("Teams have up to 3 members");
    await user.type(screen.getByLabelText("Additional rules"), "Bring your student ID.");
    await user.click(screen.getByRole("button", { name: "Create contest" }));

    expect((await screen.findByText("Contest created as a draft.")).closest("[role=status]")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/contests/new-1");
    expect(calls.find((call) => call.path === "/api/organizer/contests" && call.method === "POST")?.body).toEqual({
      title: "Weekly Practice",
      description: "",
      rules: "Bring your student ID.",
      mode: "Team",
      registrationOpensAt: "2030-01-01T03:00:00.000Z",
      registrationClosesAt: "2030-01-05T03:00:00.000Z",
      startsAt: "2030-01-06T03:00:00.000Z",
      durationMinutes: 180,
      freezeAt: null,
    });
  });

  it("fills times with shortcuts and shows the schedule as a timeline", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, organizer) });
    const user = userEvent.setup();
    renderApp("/organizer/contests/new");

    fireEvent.change(await screen.findByLabelText("Registration opens"), { target: { value: "2030-01-01 09:00" } });
    fireEvent.change(screen.getByLabelText("Contest starts"), { target: { value: "2030-01-06 09:00" } });
    await user.click(screen.getByRole("button", { name: "Close at contest start" }));
    expect((screen.getByLabelText("Registration closes") as HTMLInputElement).value).toBe("2030-01-06 09:00 AM");

    await user.click(within(screen.getByRole("group", { name: "Duration presets" })).getByRole("button", { name: "3 h" }));
    expect((screen.getByLabelText("Duration (minutes)") as HTMLInputElement).value).toBe("180");
    expect(within(screen.getByRole("group", { name: "Duration presets" })).getByRole("button", { name: "3 h" }).getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Freeze for the last hour" }));
    expect((screen.getByLabelText("Freeze standings at") as HTMLInputElement).value).toBe("2030-01-06 11:00 AM");

    const timeline = screen.getByRole("region", { name: "Timeline" });
    expect(within(timeline).getByText("Registration open for 5 d")).toBeTruthy();
    expect(within(timeline).getByText("Closes at the start")).toBeTruthy();
    expect(within(timeline).getByText("Contest runs for 3 h")).toBeTruthy();
    expect(within(timeline).getByText("Standings freeze for the last 1 h.")).toBeTruthy();
    expect(within(timeline).queryByRole("alert")).toBeNull();

    fireEvent.change(screen.getByLabelText("Registration closes"), { target: { value: "2030-01-06 10:00" } });
    expect(within(timeline).getByRole("alert").textContent).toContain("Registration closes after the contest starts.");
  });

  it("shows field errors and business-rule errors from the server", async () => {
    let attempt = 0;
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "POST /api/organizer/contests": () =>
        ++attempt === 1
          ? json(400, { title: "One or more validation errors occurred.", errors: { Title: ["The Title field is required."] } })
          : json(400, { title: "The request violates a business rule.", detail: "Registration must close no later than the contest start." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/new");

    await user.click(await screen.findByRole("button", { name: "Create contest" }));
    expect(await screen.findByText("The Title field is required.")).toBeTruthy();
    expect(screen.getByLabelText("Title").getAttribute("aria-invalid")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Create contest" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Registration must close no later than the contest start.");
  });

  it("prefills the edit form and saves with PUT", async () => {
    const draft = contest({ phase: "Draft" });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: draft, problemCount: 0 }),
      "PUT /api/organizer/contests/c-1": () => json(200, { contest: { ...draft, title: "Renamed" }, problemCount: 0 }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1/edit");

    const title = await screen.findByLabelText("Title");
    expect((title as HTMLInputElement).value).toBe(base.title);
    expect((screen.getByLabelText("Contest starts") as HTMLInputElement).value).toBe("2030-01-06 09:00 AM");
    expect((screen.getByLabelText("Freeze standings at") as HTMLInputElement).value).toBe("2030-01-06 01:00 PM");
    await user.clear(title);
    await user.type(title, "Renamed");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect((await screen.findByText("Changes saved.")).closest("[role=status]")).toBeTruthy();
    const put = calls.find((call) => call.method === "PUT");
    expect(put?.body).toMatchObject({ title: "Renamed", mode: "Team", startsAt: new Date(base.startsAt).toISOString(), freezeAt: new Date(base.freezeAt!).toISOString() });
  });

  it("locks schedule times that have already passed on a published contest", async () => {
    const published = contest({
      phase: "Published",
      registrationOpensAt: new Date(Date.now() - 3_600_000).toISOString(),
      registrationClosesAt: new Date(Date.now() + 86_400_000).toISOString(),
      startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 86_400_000 + 18_000_000).toISOString(),
      freezeAt: null,
    });
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: published, problemCount: 1 }),
    });

    renderApp("/organizer/contests/c-1/edit");

    const opens = await screen.findByLabelText("Registration opens");
    expect((opens as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("This time has passed and can't be changed.")).toBeTruthy();
    expect((screen.getByLabelText("Registration closes") as HTMLInputElement).disabled).toBe(false);
  });

  it("sends missing times as null so the server can name the field", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "POST /api/organizer/contests": () => json(400, { title: "One or more validation errors occurred.", errors: { StartsAt: ["Enter when the contest starts."] } }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/new");

    await user.click(await screen.findByRole("button", { name: "Create contest" }));

    expect(await screen.findByText("Enter when the contest starts.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ registrationOpensAt: null, startsAt: null, freezeAt: null });
  });

  it("does not offer editing once the contest has started", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest({ phase: "Running" }), problemCount: 1 }),
    });

    renderApp("/organizer/contests/c-1/edit");

    expect(await screen.findByRole("heading", { name: "This contest can no longer be edited" })).toBeTruthy();
  });

  it("confirms before publishing and reports a blocked publication", async () => {
    const draft = contest({ phase: "Draft" });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: draft, problemCount: 0 }),
      "POST /api/organizer/contests/c-1/publish": () =>
        json(400, { title: "The request violates a business rule.", detail: "A contest needs at least one problem before it can be published." }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Publish…" }));
    expect(calls.some((call) => call.path.endsWith("/publish"))).toBe(false);
    await user.click(screen.getByRole("button", { name: "Publish contest" }));

    expect((await screen.findByRole("alert")).textContent).toBe("A contest needs at least one problem before it can be published.");
    expect(screen.getByText("0 problems")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publish…" })).toBeTruthy();
  });

  it("unpublishes a contest before registration opens and deletes a draft after confirmation", async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    let current = contest({ phase: "Published", registrationOpensAt: future });
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: current, problemCount: 1 }),
      "POST /api/organizer/contests/c-1/unpublish": () => {
        current = { ...current, phase: "Draft" };
        return json(200, { contest: current, problemCount: 1 });
      },
      "DELETE /api/organizer/contests/c-1": () => json(204),
      "GET /api/organizer/contests": () => json(200, []),
    });
    const user = userEvent.setup();
    const router = renderApp("/organizer/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Unpublish…" }));
    expect(screen.getByText("Take this contest back to a draft?")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Unpublish contest" }));
    expect(await screen.findByRole("button", { name: "Publish…" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unpublish…" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Keep contest" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Delete contest" }));

    expect(await screen.findByText(`${current.title} is deleted.`)).toBeTruthy();
    expect(router.state.location.pathname).toBe("/organizer/contests");
  });

  it("explains why unpublishing is no longer offered once registration has opened", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: contest({ phase: "Published", registrationOpensAt: "2020-01-01T00:00:00Z" }), problemCount: 1 }),
    });
    renderApp("/organizer/contests/c-1");

    const section = (await screen.findByRole("heading", { name: "Unpublish" })).closest("section")!;
    expect(section.textContent).toContain(`Registration opened ${formatDateTime("2020-01-01T00:00:00Z")}, so this contest can no longer go back to a draft.`);
    expect(screen.queryByRole("button", { name: "Unpublish…" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete…" })).toBeNull();
  });

  it("shows the published state after a successful publication", async () => {
    const draft = contest({ phase: "Draft" });
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/contests/c-1": () => json(200, { contest: draft, problemCount: 1 }),
      "POST /api/organizer/contests/c-1/publish": () => json(200, { contest: { ...draft, phase: "Published" }, problemCount: 1 }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/contests/c-1");

    await user.click(await screen.findByRole("button", { name: "Publish…" }));
    await user.click(screen.getByRole("button", { name: "Publish contest" }));

    expect(await screen.findByText("Upcoming")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Publish" })).toBeNull();
    expect(screen.getByRole("link", { name: "Edit contest" })).toBeTruthy();
  });
});
