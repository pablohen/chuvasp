import { describe, expect, it } from "bun:test";
import type { Warning } from "~/features/rain/schemas";
import { sortWarnings, warningPhase } from "./active";

const NOW = Date.parse("2026-12-23T21:00:00Z");
const warning = (id: string, changes: Partial<Warning> = {}): Warning => ({
  id,
  source: "inmet",
  event: "Tempestade",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities: ["3550308"],
  startsAt: "2026-12-23T12:00:00.000Z",
  endsAt: "2026-12-24T02:59:00.000Z",
  firstSeenAt: "2026-12-23T12:00:00.000Z",
  risks: [],
  ...changes,
});
const upcoming = { startsAt: "2026-12-25T03:00:00.000Z", endsAt: null };

describe("warningPhase", () => {
  it("compares the times with now", () => {
    expect(warningPhase(warning("a"), NOW)).toBe("active");
    expect(warningPhase(warning("a", upcoming), NOW)).toBe("upcoming");
    const endsAt = "2026-12-23T21:00:00.000Z";
    expect(warningPhase(warning("a", { endsAt }), NOW)).toBe("ended");
  });

  it("takes a warning without times as active", () => {
    const w = warning("a", { startsAt: null, endsAt: null });
    expect(warningPhase(w, NOW)).toBe("active");
  });
});

describe("sortWarnings", () => {
  it("puts active first, then the most severe, then the earliest", () => {
    const items = [
      warning("upcoming severe", { ...upcoming, severity: 3 }),
      warning("ended", { endsAt: "2026-12-23T20:00:00.000Z" }),
      warning("late", { startsAt: "2026-12-23T15:00:00.000Z" }),
      warning("early"),
      warning("severe", { severity: 2 }),
    ];
    const before = [...items];
    expect(sortWarnings(items, NOW).map((w) => w.id)).toEqual([
      "severe",
      "early",
      "late",
      "upcoming severe",
    ]);
    expect(items).toEqual(before);
  });
});
