import { describe, expect, it } from "bun:test";
import { dayOf, isHistoryDay, isUnsettled, readEarly } from "./days";

/** 23:30 on 2026-12-23 in Brasília, already the 24th in UTC. */
const NOW = new Date("2026-12-24T02:30:00Z");

describe("dayOf", () => {
  it("is the day in Brasília, from a date or its milliseconds", () => {
    expect(dayOf(NOW)).toBe("2026-12-23");
    expect(dayOf(NOW.getTime())).toBe("2026-12-23");
    expect(dayOf(new Date("2026-12-24T03:00:00Z"))).toBe("2026-12-24");
  });
});

describe("isHistoryDay", () => {
  it("takes real days from 2025-01-01 to today in Brasília", () => {
    for (const good of ["2025-01-01", "2026-02-28", "2026-12-23"])
      expect(isHistoryDay(good, NOW)).toBe(true);
    for (const bad of [
      "2024-12-31",
      "2026-12-24", // Today only in UTC.
      "2027-01-01",
      "2026-13-45",
      "2026-02-29",
      "2026-2-3",
      "2026-12-16T00:00",
      "2026-12-16\n",
      "hoje",
      "",
    ])
      expect(isHistoryDay(bad, NOW)).toBe(false);
  });
});

describe("isUnsettled", () => {
  it("is true for today and yesterday only", () => {
    expect(isUnsettled("2026-12-23", NOW)).toBe(true);
    expect(isUnsettled("2026-12-22", NOW)).toBe(true);
    expect(isUnsettled("2026-12-21", NOW)).toBe(false);
  });
});

describe("readEarly", () => {
  it("compares the read with midnight in Brasília", () => {
    expect(readEarly("2026-12-16", "2026-12-17T02:59:59.000Z")).toBe(true);
    expect(readEarly("2026-12-16", "2026-12-17T03:00:00.000Z")).toBe(false);
  });
});
