import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";

const notice = {
  id: "n-1",
  title: "Practice session on Friday",
  body: "Room 301 at **3 PM**.",
  author: "Club Organizer",
  publishedAt: "2026-11-28T09:00:00Z",
  updatedAt: null,
  isPinned: false,
};

const summaries = [
  { id: "n-2", title: "Contest registration open", author: "Club Organizer", publishedAt: "2026-11-29T09:00:00Z", updatedAt: "2026-11-29T10:00:00Z", isPinned: true },
  { id: "n-1", title: notice.title, author: notice.author, publishedAt: notice.publishedAt, updatedAt: null, isPinned: false },
];

describe("notices", () => {
  it("lists notices for visitors from the header, newest first, without organizer actions", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/notices": () => json(200, summaries) });
    const user = userEvent.setup();
    renderApp("/");

    await user.click(within(await screen.findByRole("navigation", { name: "Main" })).getByRole("link", { name: "Notices" }));

    const list = await screen.findByRole("list", { name: "Notices" });
    expect(within(list).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Contest registration open", "Practice session on Friday"]);
    expect(within(list).getByText(/Edited/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "New notice" })).toBeNull();
  });

  it("explains an empty notice board", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/notices": () => json(200, []) });
    renderApp("/notices");

    expect(await screen.findByText("No notices yet.")).toBeTruthy();
  });

  it("shows a notice with its formatted body", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/notices/n-1": () => json(200, notice) });
    renderApp("/notices/n-1");

    expect(await screen.findByRole("heading", { level: 1, name: notice.title })).toBeTruthy();
    expect(screen.getByText("3 PM").tagName).toBe("STRONG");
    expect(screen.getByText(/by Club Organizer/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Edit notice" })).toBeNull();
  });

  it("lets an organizer publish a notice", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/notices": () => json(200, []),
      "POST /api/organizer/notices": () => json(201, notice),
      "GET /api/notices/n-1": () => json(200, notice),
    });
    const user = userEvent.setup();
    renderApp("/notices");

    await user.click(await screen.findByRole("link", { name: "New notice" }));
    await user.type(await screen.findByLabelText(/^Title/), notice.title);
    await user.type(screen.getByLabelText(/^Notice/), "Room 301.");
    await user.click(screen.getByRole("button", { name: "Publish notice" }));

    expect(await screen.findByText("Notice published.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ title: notice.title, body: "Room 301." });
  });

  it("shows validation errors from the server", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "POST /api/organizer/notices": () =>
        json(400, { status: 400, title: "Validation failed", errors: { Title: ["Enter a title."] } }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/notices/new");

    await user.click(await screen.findByRole("button", { name: "Publish notice" }));

    expect(await screen.findByText("Enter a title.")).toBeTruthy();
  });

  it("marks pinned notices and lets an organizer pin and unpin them", async () => {
    let current = notice;
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/notices": () => json(200, summaries),
      "GET /api/notices/n-1": () => json(200, current),
      "POST /api/organizer/notices/n-1/pin": () => json(200, (current = { ...notice, isPinned: true })),
      "POST /api/organizer/notices/n-1/unpin": () => json(200, (current = { ...notice, isPinned: false })),
    });
    const user = userEvent.setup();
    renderApp("/notices");

    const items = within(await screen.findByRole("list", { name: "Notices" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent?.startsWith("Pinned"))).toEqual([true, false]);

    await user.click(within(items[1]!).getByRole("link", { name: notice.title }));
    await user.click(await screen.findByRole("button", { name: "Pin to top" }));
    expect(await screen.findByText("Pinned")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Unpin" }));
    expect(await screen.findByRole("button", { name: "Pin to top" })).toBeTruthy();
    expect(screen.queryByText("Pinned")).toBeNull();
  });

  it("lets an organizer edit and delete a notice", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/notices/n-1": () => json(200, notice),
      "PUT /api/organizer/notices/n-1": () => json(200, { ...notice, title: "Practice session moved" }),
      "DELETE /api/organizer/notices/n-1": () => new Response(null, { status: 204 }),
      "GET /api/notices": () => json(200, []),
    });
    const user = userEvent.setup();
    renderApp("/notices/n-1");

    await user.click(await screen.findByRole("link", { name: "Edit notice" }));
    const title = await screen.findByLabelText(/^Title/);
    await user.clear(title);
    await user.type(title, "Practice session moved");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Notice saved.")).toBeTruthy();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ title: "Practice session moved", body: notice.body });

    await user.click(screen.getByRole("button", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Delete notice" }));
    expect(await screen.findByText("Notice deleted.")).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.method === "DELETE")).toBe(true));
  });
});
