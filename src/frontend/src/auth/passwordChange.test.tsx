import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, renderApp, student, unauthorized } from "../test/fakeServer";

describe("temporary password", () => {
  it("makes a student set a new password before using the app", async () => {
    let changed = false;
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, { ...student, mustChangePassword: !changed }),
      "POST /api/auth/change-password": () => {
        changed = true;
        return json(204);
      },
      "GET /api/practice/problems": () => json(200, []),
    });
    const user = userEvent.setup();
    renderApp("/practice");

    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Practice problems" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();

    await user.type(screen.getByLabelText("Current password"), "Tmp7kQ2mXp");
    await user.type(screen.getByLabelText("New password"), "NewPass2026");
    await user.type(screen.getByLabelText("Confirm new password"), "NewPass2026");
    await user.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByRole("heading", { name: "Practice problems" })).toBeTruthy();
    expect(calls.find((call) => call.method === "POST" && call.path === "/api/auth/change-password")?.body).toEqual({
      currentPassword: "Tmp7kQ2mXp",
      newPassword: "NewPass2026",
    });
  });

  it("tells students on the sign-in page how to recover their password", async () => {
    installFakeServer({ "GET /api/auth/me": unauthorized });
    renderApp("/sign-in");

    expect(await screen.findByText("Forgot your password? Ask a club organizer for a temporary password.")).toBeTruthy();
  });
});
