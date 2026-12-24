import { describe, expect, it } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import { floodPhase, isShown } from "./active";

const NOW = Date.parse("2026-12-17T15:00:00Z");
const HOUR_MS = 3600_000;
const flood = (hoursAgo: number, rest: Partial<Flood> = {}): Flood => ({
  id: "2026-12-16|RUA VITÓRIA|AMBOS|null|09:00",
  day: "2026-12-16",
  zone: "Zona Leste",
  district: "São Miguel Paulista",
  street: "RUA VITÓRIA",
  direction: "AMBOS",
  reference: null,
  startsAt: new Date(NOW - hoursAgo * HOUR_MS).toISOString(),
  endsAt: null,
  open: true,
  passable: false,
  place: { precision: "none" },
  ...rest,
});

describe("floodPhase", () => {
  it("is active for 24 hours while CGE gives no end", () => {
    expect(floodPhase(flood(23), NOW)).toBe("active");
    expect(floodPhase(flood(24), NOW)).toBe("unknown");
    expect(floodPhase(flood(25), NOW)).toBe("unknown");
  });

  it("has ended once CGE gives an end", () => {
    const endsAt = new Date(NOW - HOUR_MS).toISOString();
    expect(floodPhase(flood(2, { open: false, endsAt }), NOW)).toBe("ended");
    expect(floodPhase(flood(30, { open: false, endsAt }), NOW)).toBe("ended");
  });

  it("is active until an end still to come, if CGE says so", () => {
    const at = (hours: number) => new Date(NOW + hours * HOUR_MS).toISOString();
    expect(floodPhase(flood(2, { endsAt: at(1) }), NOW)).toBe("active");
    expect(floodPhase(flood(2, { endsAt: at(0) }), NOW)).toBe("ended");
    expect(floodPhase(flood(2, { open: false, endsAt: at(1) }), NOW)).toBe(
      "ended",
    );
  });

  it("is never active when CGE marks it inactive, even with no end", () => {
    expect(floodPhase(flood(2, { open: false }), NOW)).toBe("unknown");
  });
});

describe("isShown", () => {
  /** 09:00 on the 16th in Brasília. */
  const open = flood(0, { startsAt: "2026-12-16T12:00:00.000Z" });
  const shown = (f: Flood, at: string) => isShown(f, Date.parse(at));

  it("keeps yesterday's open floods until today ends", () => {
    for (const at of [
      "2026-12-17T03:30:00Z", // 00:30
      "2026-12-17T15:15:00Z", // 12:15
      "2026-12-18T02:50:00Z", // 23:50
    ])
      expect(shown(open, at)).toBe(true);
    expect(shown(open, "2026-12-18T03:05:00Z")).toBe(false);
  });

  it("lets go of yesterday's once CGE closes them", () => {
    const at = "2026-12-17T15:15:00Z";
    expect(shown({ ...open, open: false }, at)).toBe(false);
    const endsAt = "2026-12-16T20:00:00.000Z";
    expect(shown({ ...open, open: false, endsAt }, at)).toBe(false);
  });

  it("keeps an open flood when the browser's clock is a little behind", () => {
    expect(shown(open, "2026-12-16T02:59:00Z")).toBe(true);
  });
});
