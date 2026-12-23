import { describe, expect, it } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import { floodPhase } from "./active";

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

  it("is never active when CGE marks it inactive, even with no end", () => {
    expect(floodPhase(flood(2, { open: false }), NOW)).toBe("unknown");
  });
});
