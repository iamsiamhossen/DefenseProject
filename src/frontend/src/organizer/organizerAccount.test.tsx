import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { installFakeServer, json, organizer, renderApp } from "../test/fakeServer";
import type { OrganizerProfile } from "./organizerProfileApi";

const profile = (overrides: Partial<OrganizerProfile> = {}): OrganizerProfile => ({
  id: organizer.id,
  fullName: organizer.fullName,
  email: organizer.email,
  designation: "Contest coordinator",
  department: "CSE",
  phone: null,
  activity: {
    clarificationsAnswered: 4,
    studentsReviewed: 12,
    participantActions: 1,
    submissionsCancelled: 2,
    accountsDisabled: 0,
    pendingStudents: 3,
    contests: { draft: 1, upcoming: 2, running: 1, ended: 0, finalized: 5 },
  },
  ...overrides,
});

const team = [
  { id: organizer.id, fullName: organizer.fullName, email: organizer.email, designation: "Contest coordinator", department: "CSE", phone: null },
  { id: "o-2", fullName: "Arif Hasan", email: "arif@kyau.test", designation: "Club president", department: "EEE", phone: "01712345678" },
];

describe("organizer account", () => {
  it("shows the club role, the platform and own activity, and the organizer team", async () => {
    installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/me": () => json(200, profile()),
      "GET /api/organizer/team": () => json(200, team),
    });
    renderApp("/account");

    expect(await screen.findByRole("heading", { level: 1, name: organizer.fullName })).toBeTruthy();
    expect(screen.getByText("Contest coordinator, CSE")).toBeTruthy();
    const activity = within(screen.getByRole("region", { name: "Activity" }));
    expect(activity.getByText("Running contests").nextSibling?.textContent).toBe("1");
    expect(activity.getByText("Students reviewed").nextSibling?.textContent).toBe("12");
    expect(activity.getByRole("link", { name: "Review" }).getAttribute("href")).toBe("/organizer/students?status=Pending");

    const rows = within(await screen.findByRole("table", { name: "Organizers" })).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["Club OrganizerYou", "Contest coordinator", "CSE", "organizer@kyau.test"],
      ["Arif Hasan", "Club president", "EEE", "arif@kyau.test01712345678"],
    ]);
  });

  it("edits the profile details and updates the name in the header", async () => {
    let saved = false;
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, saved ? { ...organizer, fullName: "Nusrat Jahan" } : organizer),
      "GET /api/organizer/me": () => json(200, profile()),
      "PUT /api/organizer/me": () => {
        saved = true;
        return json(200, profile({ fullName: "Nusrat Jahan", phone: "+880 1712-345678" }));
      },
      "GET /api/organizer/team": () => json(200, team),
    });
    const user = userEvent.setup();
    renderApp("/account");

    await user.click(await screen.findByRole("button", { name: "Edit details" }));
    const name = screen.getByLabelText("Full name");
    await user.clear(name);
    await user.type(name, "Nusrat Jahan");
    await user.type(screen.getByLabelText("Phone"), "+880 1712-345678");
    await user.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Profile saved.")).toBeTruthy();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ fullName: "Nusrat Jahan", designation: "Contest coordinator", department: "CSE", phone: "+880 1712-345678" });
    expect(screen.getByRole("heading", { level: 1, name: "Nusrat Jahan" })).toBeTruthy();
    await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("button", { name: "Account menu for Nusrat Jahan" })).toBeTruthy());
  });

  it("changes the password after checking the confirmation", async () => {
    let attempt = 0;
    const calls = installFakeServer({
      "GET /api/auth/me": () => json(200, organizer),
      "GET /api/organizer/me": () => json(200, profile()),
      "GET /api/organizer/team": () => json(200, team),
      "POST /api/auth/change-password": () =>
        ++attempt === 1
          ? json(400, { title: "One or more validation errors occurred.", errors: { CurrentPassword: ["The current password is incorrect."] } })
          : json(204),
    });
    const user = userEvent.setup();
    renderApp("/account");

    const form = within(await screen.findByRole("form", { name: "Change password" }));
    expect(form.getByText("Use 8 to 15 characters with at least one uppercase letter, one lowercase letter and one digit.")).toBeTruthy();
    await user.type(form.getByLabelText("Current password"), "OldPass2025");
    await user.type(form.getByLabelText("New password"), "NewPass2026");
    await user.type(form.getByLabelText("Confirm new password"), "NewPass2027");
    await user.click(form.getByRole("button", { name: "Change password" }));
    expect(form.getByText("The new passwords don't match.")).toBeTruthy();
    expect(calls.some((call) => call.path === "/api/auth/change-password")).toBe(false);

    await user.clear(form.getByLabelText("Confirm new password"));
    await user.type(form.getByLabelText("Confirm new password"), "NewPass2026");
    await user.click(form.getByRole("button", { name: "Change password" }));
    expect(await form.findByText("The current password is incorrect.")).toBeTruthy();

    await user.click(form.getByRole("button", { name: "Change password" }));
    expect(await form.findByText(/Password changed\./)).toBeTruthy();
    expect(calls.filter((call) => call.path === "/api/auth/change-password").at(-1)?.body).toEqual({ currentPassword: "OldPass2025", newPassword: "NewPass2026" });
    expect((form.getByLabelText("Current password") as HTMLInputElement).value).toBe("");
  });
});
