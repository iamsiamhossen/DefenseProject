import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { installFakeServer, renderApp, unauthorized } from "../test/fakeServer";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

describe("theme", () => {
  it("switches between light and dark and remembers the choice", async () => {
    document.documentElement.dataset.theme = "light";
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => new Response("[]", { headers: { "Content-Type": "application/json" } }) });
    const user = userEvent.setup();
    renderApp("/contests");

    const toggle = await screen.findByRole("button", { name: "Dark mode" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    await user.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("kyau-theme")).toBe("dark");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    await user.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("kyau-theme")).toBe("light");
  });

  it("starts from the theme chosen before the page loaded", async () => {
    document.documentElement.dataset.theme = "dark";
    installFakeServer({ "GET /api/auth/me": unauthorized, "GET /api/contests": () => new Response("[]", { headers: { "Content-Type": "application/json" } }) });
    renderApp("/contests");

    expect((await screen.findByRole("button", { name: "Dark mode" })).getAttribute("aria-pressed")).toBe("true");
  });
});
