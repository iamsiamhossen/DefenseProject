import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { installFakeServer, json, organizer, renderApp, student, unauthorized } from "../test/fakeServer";

const post = {
  id: "b-1",
  title: "Segment trees",
  summary: "Range queries in O(log n).",
  category: "Tutorial",
  body: "Build it with **recursion**.",
  author: "Club Organizer",
  publishedAt: "2026-11-28T09:00:00Z",
  updatedAt: null,
};

const experience = {
  id: "b-2",
  title: "Our first ICPC regional",
  summary: "What we learned in Dhaka.",
  category: "Experience",
  author: "Club Organizer",
  publishedAt: "2026-11-29T09:00:00Z",
  updatedAt: null,
};

const summary = { id: post.id, title: post.title, summary: post.summary, category: post.category, author: post.author, publishedAt: post.publishedAt, updatedAt: null };

describe("blog", () => {
  it("lists posts from the header with their category and summary, without organizer actions", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/blog": () => json(200, [experience, summary]) });
    const user = userEvent.setup();
    renderApp("/");

    await user.click(within(await screen.findByRole("navigation", { name: "Main" })).getByRole("link", { name: "Blog" }));

    const list = await screen.findByRole("list", { name: "Blog posts" });
    expect(within(list).getAllByRole("heading").map((heading) => heading.textContent)).toEqual(["Our first ICPC regional", "Segment trees"]);
    expect(within(list).getByText("Club experience")).toBeTruthy();
    expect(within(list).getByText("Range queries in O(log n).")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "New post" })).toBeNull();
  });

  it("filters posts by category", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, student),
      "GET /api/blog": () => json(200, [experience, summary]),
      "GET /api/blog?category=Tutorial": () => json(200, []),
    });
    const user = userEvent.setup();
    renderApp("/blog");

    await screen.findByRole("list", { name: "Blog posts" });
    await user.click(within(screen.getByRole("group", { name: "Filter by category" })).getByRole("button", { name: "Tutorial" }));

    expect(await screen.findByText("No tutorial posts yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tutorial" }).getAttribute("aria-pressed")).toBe("true");
    expect(calls.some((call) => call.path === "/api/blog?category=Tutorial")).toBe(true);
  });

  it("shows a post with its formatted body", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/blog/b-1": () => json(200, post) });
    renderApp("/blog/b-1");

    expect(await screen.findByRole("heading", { level: 1, name: post.title })).toBeTruthy();
    expect(screen.getByText("Tutorial")).toBeTruthy();
    expect(screen.getByText("recursion").tagName).toBe("STRONG");
    expect(screen.queryByRole("link", { name: "Edit post" })).toBeNull();
  });

  it("reads like an article: reading time, contents, text size, copyable code and a reading mode", async () => {
    localStorage.removeItem("kyau-reading-size");
    const long = {
      ...post,
      body: `${"word ".repeat(440)}\n\n## The idea\n\nText.\n\n### Sum at least $S$\n\n\`\`\`cpp\nint main() {}\n\`\`\`\n\n## The idea\n\nAgain.`,
    };
    installFakeServer({ "GET /api/auth/me": () => json(200, student), "GET /api/blog/b-1": () => json(200, long) });
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    renderApp("/blog/b-1");

    await screen.findByRole("heading", { level: 1, name: post.title });
    expect(screen.getByText("2 min read")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All posts" }).getAttribute("href")).toBe("/blog");

    const contents = await screen.findByRole("navigation", { name: "On this page" });
    expect(within(contents).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["The idea", "#the-idea"],
      ["Sum at least S", "#sum-at-least-s"],
      ["The idea", "#the-idea-2"],
    ]);

    const size = screen.getByRole("group", { name: "Text size" });
    expect(within(size).getByText("Medium")).toBeTruthy();
    await user.click(within(size).getByRole("button", { name: "Larger text" }));
    expect(within(size).getByText("Large")).toBeTruthy();
    expect((within(size).getByRole("button", { name: "Larger text" }) as HTMLButtonElement).disabled).toBe(true);
    expect(localStorage.getItem("kyau-reading-size")).toBe("2");

    expect(screen.getByText("C++")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith("int main() {}");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Reading mode" }));
    expect(document.documentElement.dataset.reading).toBe("on");
    expect(screen.queryByRole("navigation", { name: "On this page" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(document.documentElement.dataset.reading).toBeUndefined();
    expect(screen.getByRole("button", { name: "Reading mode" })).toBeTruthy();
    localStorage.removeItem("kyau-reading-size");
  });

  it("lets an organizer publish a post with a category", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/blog": () => json(200, []),
      "POST /api/organizer/blog": () => json(201, post),
      "GET /api/blog/b-1": () => json(200, post),
    });
    const user = userEvent.setup();
    renderApp("/blog");

    await user.click(await screen.findByRole("link", { name: "New post" }));
    await user.type(await screen.findByLabelText(/^Title/), post.title);
    await user.selectOptions(screen.getByLabelText("Category"), "Tutorial");
    await user.type(screen.getByLabelText(/^Summary/), post.summary);
    await user.type(screen.getByLabelText(/^Post/), "Build it.");
    await user.click(screen.getByRole("button", { name: "Publish post" }));

    expect(await screen.findByText("Post published.")).toBeTruthy();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({ title: post.title, summary: post.summary, category: "Tutorial", body: "Build it." });
  });

  it("shows validation errors from the server", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "POST /api/organizer/blog": () => json(400, { status: 400, title: "Validation failed", errors: { Summary: ["Write a short summary."] } }),
    });
    const user = userEvent.setup();
    renderApp("/organizer/blog/new");

    await user.click(await screen.findByRole("button", { name: "Publish post" }));

    expect(await screen.findByText("Write a short summary.")).toBeTruthy();
  });

  it("lets an organizer edit and delete a post", async () => {
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/blog/b-1": () => json(200, post),
      "PUT /api/organizer/blog/b-1": () => json(200, { ...post, category: "Article" }),
      "DELETE /api/organizer/blog/b-1": () => new Response(null, { status: 204 }),
      "GET /api/blog": () => json(200, []),
    });
    const user = userEvent.setup();
    renderApp("/blog/b-1");

    await user.click(await screen.findByRole("link", { name: "Edit post" }));
    await user.selectOptions(await screen.findByLabelText("Category"), "Article");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Post saved.")).toBeTruthy();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ title: post.title, summary: post.summary, category: "Article", body: post.body });

    await user.click(screen.getByRole("button", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Delete post" }));
    expect(await screen.findByText("Post deleted.")).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.method === "DELETE")).toBe(true));
  });
});
