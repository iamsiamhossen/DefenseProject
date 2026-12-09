import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";

describe("password visibility", () => {
  it.each(["/sign-in", "/register"])("shows and hides the password on %s", async (path) => {
    installFakeServer({ "GET /api/auth/me": unauthorized });
    const user = userEvent.setup();
    renderApp(path);

    const password = (await screen.findByLabelText("Password")) as HTMLInputElement;
    await user.type(password, "Secret12");
    expect(password.type).toBe("password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    expect(password.value).toBe("Secret12");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password.type).toBe("password");
    expect(screen.getByRole("button", { name: "Show password" }).getAttribute("type")).toBe("button");
  });

  it("does not submit the form when the eye button is pressed", async () => {
    const calls = installFakeServer({ "GET /api/auth/me": unauthorized });
    const user = userEvent.setup();
    renderApp("/sign-in");

    await user.type(await screen.findByLabelText("Student ID or organizer email"), "KYAU-1");
    await user.type(screen.getByLabelText("Password"), "Secret12");
    await user.click(screen.getByRole("button", { name: "Show password" }));

    expect(calls.some((call) => call.path === "/api/auth/login")).toBe(false);
  });

  it("shows and hides each password in the change password form on its own", async () => {
    installFakeServer({ "GET /api/auth/me": () => json(200, { ...student, mustChangePassword: true }) });
    const user = userEvent.setup();
    renderApp("/");

    const current = (await screen.findByLabelText("Current password")) as HTMLInputElement;
    const fresh = screen.getByLabelText("New password") as HTMLInputElement;
    const confirm = screen.getByLabelText("Confirm new password") as HTMLInputElement;
    const toggles = screen.getAllByRole("button", { name: "Show password" });
    expect(toggles).toHaveLength(3);

    await user.click(toggles[1]!);
    expect(fresh.type).toBe("text");
    expect(current.type).toBe("password");
    expect(confirm.type).toBe("password");
    expect(toggles[1]!.getAttribute("aria-controls")).toBe(fresh.id);
  });
});
