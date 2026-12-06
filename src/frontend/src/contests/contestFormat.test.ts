import { describe, expect, it } from "vitest";
import { formatDuration, formatWallTime, fromDhakaInput, parseWallTime, registrationStatus, toDhakaInput } from "./contestFormat";
import type { ContestSummary } from "./contestsApi";

describe("contest formatting", () => {
  it.each([
    [45, "45 min"],
    [60, "1 h"],
    [150, "2 h 30 min"],
    [300, "5 h"],
  ])("formats %i minutes as %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });

  it("reads and writes contest times in Asia/Dhaka whatever the device time zone", () => {
    expect(fromDhakaInput("2030-01-10 09:30")).toBe("2030-01-10T03:30:00.000Z");
    expect(fromDhakaInput("2030-01-10T09:30")).toBe("2030-01-10T03:30:00.000Z");
    expect(fromDhakaInput("2030-01-01 05:00")).toBe("2029-12-31T23:00:00.000Z");
    expect(toDhakaInput("2030-01-10T03:30:00Z")).toBe("2030-01-10 09:30 AM");
    expect(toDhakaInput("2029-12-31T23:00:00Z")).toBe("2030-01-01 05:00 AM");
  });

  it("treats an empty or malformed time as missing", () => {
    expect(fromDhakaInput("")).toBeNull();
    expect(fromDhakaInput("not a date")).toBeNull();
    expect(fromDhakaInput("2030-02-30 10:00")).toBeNull();
    expect(fromDhakaInput("2030-01-10 24:00")).toBeNull();
    expect(toDhakaInput(null)).toBe("");
    expect(parseWallTime(" 2028-2-29 7:05 ")).toEqual({ year: 2028, month: 2, day: 29, hour: 7, minute: 5 });
  });

  describe("registration status", () => {
    const contest: ContestSummary = {
      id: "1",
      title: "Contest",
      mode: "Individual",
      phase: "Published",
      registrationOpensAt: "2030-01-01T00:00:00Z",
      registrationClosesAt: "2030-01-05T00:00:00Z",
      startsAt: "2030-01-06T00:00:00Z",
      endsAt: "2030-01-06T05:00:00Z",
      isRegistrationOpen: false,
    };

    it("says when registration opens before the window", () => {
      expect(registrationStatus(contest, new Date("2029-12-31T00:00:00Z"))).toMatch(/^Registration opens /);
    });

    it("says when registration closes while it is open", () => {
      expect(registrationStatus({ ...contest, isRegistrationOpen: true }, new Date("2030-01-02T00:00:00Z"))).toMatch(
        /^Registration open until /,
      );
    });

    it("says registration is closed after the window", () => {
      expect(registrationStatus(contest, new Date("2030-01-05T00:00:00Z"))).toBe("Registration closed");
    });
  });

  it.each([
    ["2030-01-06 9:05 pm", 21, 5],
    ["2030-01-06 12:00 AM", 0, 0],
    ["2030-01-06 12:30 PM", 12, 30],
    ["2030-01-06 01:15 a.m.", 1, 15],
    ["2030-01-06 14:00", 14, 0],
  ])("reads %s as hour %i", (text, hour, minute) => {
    expect(parseWallTime(text)).toMatchObject({ hour, minute });
  });

  it.each(["2030-01-06 13:00 PM", "2030-01-06 00:30 AM", "2030-01-06 24:00", "2030-01-06 9:00 XM"])("rejects %s", (text) => {
    expect(parseWallTime(text)).toBeNull();
  });

  it("writes times in the 12-hour form", () => {
    expect(formatWallTime({ year: 2030, month: 1, day: 6, hour: 0, minute: 5 })).toBe("2030-01-06 12:05 AM");
    expect(formatWallTime({ year: 2030, month: 1, day: 6, hour: 12, minute: 0 })).toBe("2030-01-06 12:00 PM");
    expect(formatWallTime({ year: 2030, month: 1, day: 6, hour: 23, minute: 59 })).toBe("2030-01-06 11:59 PM");
  });
});
