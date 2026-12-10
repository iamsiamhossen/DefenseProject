import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCountdown, spokenCountdown } from "../components/Countdown";
import { ContestClock, RegistrationClock } from "./ContestClock";

afterEach(() => {
  vi.useRealTimers();
});

describe("contest clock", () => {
  it.each([
    [0, "00:00:00"],
    [-5_000, "00:00:00"],
    [59_999, "00:00:59"],
    [3_723_000, "01:02:03"],
    [90_061_000, "1d 01:01:01"],
  ])("formats %i ms as %s", (ms, expected) => {
    expect(formatCountdown(ms)).toBe(expected);
  });

  it.each([
    [3_723_000, "1 hour, 2 minutes, 3 seconds"],
    [90_061_000, "1 day, 1 hour, 1 minute, 1 second"],
  ])("reads %i ms as %s", (ms, expected) => {
    expect(spokenCountdown(ms)).toBe(expected);
  });

  it("counts down to the end, shows the freeze and asks for a refresh when time is up", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-06T07:59:58Z"));
    const onElapsed = vi.fn();
    render(
      <ContestClock
        contest={{ phase: "Running", startsAt: "2030-01-06T03:00:00Z", endsAt: "2030-01-06T08:00:00Z", freezeAt: "2030-01-06T07:00:00Z" }}
        variant="bar"
        onElapsed={onElapsed}
      />,
    );

    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("Time remaining 0 hours, 0 minutes, 2 seconds");
    expect(screen.getByText("Scoreboard frozen")).toBeTruthy();
    expect(onElapsed).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("Time remaining 0 hours, 0 minutes, 0 seconds");
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });

  it("counts down to the start of an upcoming contest", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-06T02:30:00Z"));
    render(<ContestClock contest={{ phase: "Published", startsAt: "2030-01-06T03:00:00Z", endsAt: "2030-01-06T08:00:00Z", freezeAt: null }} variant="inline" />);

    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("Starts in 0 hours, 30 minutes, 0 seconds");
  });

  it("asks for a refresh when an upcoming contest reaches its start, until it is running", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-06T02:59:58Z"));
    const onElapsed = vi.fn();
    const upcoming = { phase: "Published" as const, startsAt: "2030-01-06T03:00:00Z", endsAt: "2030-01-06T08:00:00Z", freezeAt: null };
    const { rerender } = render(<ContestClock contest={upcoming} variant="bar" onElapsed={onElapsed} />);
    expect(onElapsed).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(onElapsed).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(onElapsed).toHaveBeenCalledTimes(2);

    rerender(<ContestClock contest={{ ...upcoming, phase: "Running" }} variant="bar" onElapsed={onElapsed} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(onElapsed).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["2029-12-31T21:00:00Z","Registration opens in 6 hours, 0 minutes, 0 seconds"],
    ["2030-01-04T03:00:00Z", "Registration closes in 1 day, 0 hours, 0 minutes, 0 seconds"],
  ])("counts registration separately from the contest at %s", (now, label) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    render(<RegistrationClock contest={{ phase: "Published", registrationOpensAt: "2030-01-01T03:00:00Z", registrationClosesAt: "2030-01-05T03:00:00Z" }} />);

    expect(screen.getByRole("region", { name: "Registration" })).toBeTruthy();
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe(label);
  });

  it("says when registration has closed and asks for a refresh when it opens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T02:59:59Z"));
    const onChanged = vi.fn();
    const { rerender } = render(
      <RegistrationClock contest={{ phase: "Published", registrationOpensAt: "2030-01-01T03:00:00Z", registrationClosesAt: "2030-01-05T03:00:00Z" }} onChanged={onChanged} />,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(onChanged).toHaveBeenCalled();

    vi.setSystemTime(new Date("2030-01-05T04:00:00Z"));
    rerender(<RegistrationClock contest={{ phase: "Published", registrationOpensAt: "2030-01-01T03:00:00Z", registrationClosesAt: "2030-01-05T03:00:00Z" }} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText("Registration closed")).toBeTruthy();
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("shows nothing once the contest is running", () => {
    render(<RegistrationClock contest={{ phase: "Running", registrationOpensAt: "2030-01-01T03:00:00Z", registrationClosesAt: "2030-01-05T03:00:00Z" }} />);
    expect(screen.queryByRole("region", { name: "Registration" })).toBeNull();
  });
});
