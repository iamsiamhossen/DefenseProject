import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dateTimeFormatError, DateTimeField, placePopover } from "./DateTimeField";

function Harness({ initial = "", clearable = false }: { initial?: string; clearable?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DateTimeField label="Contest starts" value={value} onChange={setValue} clearable={clearable} />
      <output data-testid="value">{value}</output>
      <button type="button">Elsewhere</button>
    </>
  );
}

const field = () => screen.getByLabelText("Contest starts") as HTMLInputElement;
const openPicker = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Choose contest starts date and time" }));

describe("date-time field", () => {
  it("accepts typed times, normalises them and previews the Dhaka time", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(field(), "2030-1-6 9:05");
    await user.tab();

    expect(field().value).toBe("2030-01-06 09:05 AM");
    expect(field().getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(/2030/, { selector: "p" }).textContent).toMatch(/9:05/);
  });

  it("explains a malformed time after leaving the field", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(field(), "next friday");
    await user.tab();

    expect(screen.getByText(dateTimeFormatError)).toBeTruthy();
    expect(field().getAttribute("aria-invalid")).toBe("true");

    await user.clear(field());
    await user.type(field(), "2030-01-06 10:00");
    expect(screen.queryByText(dateTimeFormatError)).toBeNull();
  });

  it("picks a day and time with the keyboard and returns focus on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2030-01-06 09:00" />);

    await openPicker(user);
    const dialog = screen.getByRole("dialog", { name: "Contest starts: choose date and time" });
    expect(within(dialog).getByText("January 2030")).toBeTruthy();
    const selected = within(dialog).getByRole("button", { name: /January 6, 2030|6 January 2030/ });
    expect(document.activeElement).toBe(selected);

    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/14/);
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 09:00 AM");

    await user.keyboard("{PageDown}");
    expect(within(dialog).getByText("February 2030")).toBeTruthy();

    const hour = within(dialog).getByRole("spinbutton", { name: "Hour" });
    await user.click(hour);
    await user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 10:00 AM");
    await user.clear(hour);
    await user.type(hour, "06");
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 06:00 AM");
    await user.click(within(within(dialog).getByRole("group", { name: "AM or PM" })).getByRole("button", { name: "PM" }));
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 06:00 PM");
    await user.type(hour, "13");
    await user.tab();
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 06:00 PM");
    const minute = within(dialog).getByRole("spinbutton", { name: "Minute" });
    await user.click(minute);
    await user.keyboard("{ArrowUp}");
    expect(screen.getByTestId("value").textContent).toBe("2030-01-14 06:05 PM");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Choose contest starts date and time" }));
  });

  it("selects a day with the mouse, clears an optional time and closes on an outside click", async () => {
    const user = userEvent.setup();
    render(<Harness initial="2030-01-06 09:00" clearable />);

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: /February 3, 2030|3 February 2030/ }));
    expect(screen.getByTestId("value").textContent).toBe("2030-02-03 09:00 AM");
    expect(screen.getByRole("gridcell", { selected: true }).textContent).toBe("3");

    await user.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(field().value).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("suggests today and the next five-minute time for an empty field, saved only on Done", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-06T03:02:30Z"));
    const user = userEvent.setup();
    render(<Harness />);

    await openPicker(user);
    expect(screen.getByRole("gridcell", { selected: true }).textContent).toBe("6");
    expect((screen.getByRole("spinbutton", { name: "Hour" }) as HTMLInputElement).value).toBe("09");
    expect((screen.getByRole("spinbutton", { name: "Minute" }) as HTMLInputElement).value).toBe("05");
    expect(screen.getByRole("button", { name: "AM" }).getAttribute("aria-pressed")).toBe("true");

    await user.keyboard("{Escape}");
    expect(field().value).toBe("");

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(field().value).toBe("2030-01-06 09:05 AM");
  });

  it("rolls the suggestion into the next day just before midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-06T17:57:10Z"));
    const user = userEvent.setup();
    render(<Harness />);

    await openPicker(user);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(field().value).toBe("2030-01-07 12:00 AM");
  });

  it("keeps showing an existing value instead of the current time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-06T03:02:30Z"));
    const user = userEvent.setup();
    render(<Harness initial="2030-03-15 06:30 PM" />);

    await openPicker(user);
    expect(screen.getByRole("gridcell", { selected: true }).textContent).toBe("15");
    expect((screen.getByRole("spinbutton", { name: "Hour" }) as HTMLInputElement).value).toBe("06");
    expect((screen.getByRole("spinbutton", { name: "Minute" }) as HTMLInputElement).value).toBe("30");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(field().value).toBe("2030-03-15 06:30 PM");
  });

  it("opens as a bottom sheet on phones and closes when the backdrop is tapped", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const user = userEvent.setup();
    render(<Harness initial="2030-01-06 09:00" />);

    await openPicker(user);
    expect(screen.getByRole("dialog").className).toContain("bottom-0");
    await user.click(screen.getByTestId("picker-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("picker placement", () => {
  const viewport = { width: 1280, height: 800 };
  const size = { width: 304, height: 420 };

  it("opens below the field when it fits", () => {
    expect(placePopover({ top: 100, bottom: 140, left: 40 }, size, viewport, 64)).toEqual({ top: 146, left: 40, maxHeight: 646 });
  });

  it("flips above the field near the bottom of the screen", () => {
    expect(placePopover({ top: 700, bottom: 740, left: 40 }, size, viewport, 64)).toEqual({ top: 274, left: 40, maxHeight: 622 });
  });

  it("keeps the picker inside the right edge", () => {
    expect(placePopover({ top: 100, bottom: 140, left: 1100 }, size, viewport, 64).left).toBe(968);
  });

  it("shifts the whole picker onto the screen when neither side of the field has room", () => {
    expect(placePopover({ top: 300, bottom: 340, left: 40 }, size, { width: 1280, height: 600 }, 64)).toEqual({ top: 172, left: 40, maxHeight: 420 });
    expect(placePopover({ top: 380, bottom: 420, left: 40 }, size, { width: 1280, height: 600 }, 64)).toEqual({ top: 72, left: 40, maxHeight: 520 });
  });

  it("shows the Done button of a picker that opens above a field with too little room on either side", () => {
    const placement = placePopover({ top: 466, bottom: 506, left: 312 }, { width: 304, height: 420 }, { width: 1440, height: 900 }, 57);

    expect(placement.top).toBe(65);
    expect(placement.maxHeight).toBeGreaterThanOrEqual(420);
    expect(placement.top + 420).toBeLessThanOrEqual(900 - 8);
  });

  it("scrolls only when the screen is shorter than the picker", () => {
    expect(placePopover({ top: 200, bottom: 240, left: 40 }, size, { width: 1280, height: 400 }, 64)).toEqual({ top: 72, left: 40, maxHeight: 320 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
