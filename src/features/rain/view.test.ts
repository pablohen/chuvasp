import { describe, expect, it } from "bun:test";
import { RainSearchSchema, type Station } from "./schemas";
import {
  bandOf,
  distanceKm,
  formatAgo,
  isStale,
  nearest,
  rainNote,
  rainOf,
  shortName,
  visibleStations,
  wettest,
} from "./view";

const station = (over: Partial<Station>): Station => ({
  id: "1",
  name: "Teste",
  owner: "SAISP",
  city: "São Paulo",
  lat: -23.55,
  lon: -46.63,
  gap: 10,
  lastAt: "2026-12-22T21:00:00.000Z",
  h1: 0,
  h6: 0,
  h24: 0,
  ...over,
});
const ids = (list: Station[]) => list.map((s) => s.id);

describe("bandOf", () => {
  it("separates silence from no rain", () => {
    expect(bandOf(null, 1)).toBe("silent");
    expect(bandOf(0, 1)).toBe("dry");
  });
  it("starts a band at each step of its window", () => {
    expect(bandOf(0.2, 1)).toBe(1);
    expect(bandOf(5, 1)).toBe(2);
    expect(bandOf(50, 1)).toBe(5);
    expect(bandOf(50, 24)).toBe(4);
  });
});

describe("visibleStations", () => {
  const list = [
    station({ id: "daily", gap: 1440, h1: null, h6: null, h24: 3 }),
    station({ id: "silent", h1: null }),
    station({ id: "wet", h1: 2 }),
  ];
  it("shows daily stations only over 24 hours", () => {
    expect(ids(visibleStations(list, 1))).toEqual(["silent", "wet"]);
    expect(ids(visibleStations(list, 6))).toEqual(["silent", "wet"]);
    expect(ids(visibleStations(list, 24))).toEqual(["daily", "silent", "wet"]);
  });
});

describe("wettest", () => {
  it("ranks stations with rain, most first", () => {
    const list = [
      station({ id: "dry" }),
      station({ id: "some", h1: 3 }),
      station({ id: "silent", h1: null }),
      station({ id: "most", h1: 30 }),
      station({ id: "least", h1: 0.2 }),
    ];
    expect(ids(wettest(list, 1, 2))).toEqual(["most", "some"]);
    expect(ids(wettest(list, 1, 10))).toEqual(["most", "some", "least"]);
    expect(rainOf(list[3] as Station, 1)).toBe(30);
  });
});

describe("distance", () => {
  const se = { lat: -23.5503, lon: -46.6339 };
  it("measures Sé to Guarulhos airport", () => {
    const km = distanceKm(se, { lat: -23.4356, lon: -46.4731 });
    expect(km).toBeGreaterThan(19);
    expect(km).toBeLessThan(22);
  });
  it("lists the nearest stations first", () => {
    const list = [
      station({ id: "far", lat: -23.8 }),
      station({ id: "near", lat: -23.551, lon: -46.634 }),
      station({ id: "mid", lat: -23.6 }),
    ];
    expect(nearest(list, se, 2).map((n) => n.station.id)).toEqual([
      "near",
      "mid",
    ]);
  });
});

describe("isStale", () => {
  const now = Date.parse("2026-12-22T21:00:00Z");
  it("allows 45 minutes", () => {
    expect(isStale("2026-12-22T20:15:00Z", now)).toBe(false);
    expect(isStale("2026-12-22T20:14:00Z", now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });
});

describe("formatAgo", () => {
  const now = Date.parse("2026-12-22T21:00:00Z");
  it("reads naturally at each scale", () => {
    expect(formatAgo("2026-12-22T20:59:40Z", now)).toBe("agora");
    expect(formatAgo("2026-12-22T21:00:30Z", now)).toBe("agora");
    expect(formatAgo("2026-12-22T20:48:00Z", now)).toBe("há 12 min");
    expect(formatAgo("2026-12-22T18:10:00Z", now)).toBe("há 2 h");
    expect(formatAgo("2026-12-21T20:00:00Z", now)).toBe("há 1 dia");
    expect(formatAgo("2026-12-19T20:00:00Z", now)).toBe("há 3 dias");
  });
});

describe("shortName", () => {
  it("drops the city SIBH repeats in the name", () => {
    expect(shortName("Osasco (Córrego Bussocaba)", "Osasco")).toBe(
      "Córrego Bussocaba",
    );
    expect(shortName("Biritiba-Mirim (AT-22 Jusante)", "Biritiba Mirim")).toBe(
      "AT-22 Jusante",
    );
  });
  it("keeps other names whole", () => {
    expect(shortName("Mirante (norte)", "São Paulo")).toBe("Mirante (norte)");
    expect(shortName("Vila Mariana", "São Paulo")).toBe("Vila Mariana");
  });
});

describe("RainSearchSchema", () => {
  it("drops invalid and default windows instead of failing", () => {
    expect(RainSearchSchema.parse({ h: 7 }).h).toBeUndefined();
    expect(RainSearchSchema.parse({ h: "abc" }).h).toBeUndefined();
    expect(RainSearchSchema.parse({ h: 1 }).h).toBeUndefined();
    expect(RainSearchSchema.parse({ h: 6 }).h).toBe(6);
  });
  it("reads a numeric station id from the URL as text", () => {
    expect(RainSearchSchema.parse({ station: 920 }).station).toBe("920");
    expect(RainSearchSchema.parse({ station: {} }).station).toBeUndefined();
  });
});

describe("rainNote", () => {
  const nowMs = Date.parse("2026-12-22T21:00:00Z");
  const data = (minutes: number, failing = false) => ({
    snapshotAt: new Date(nowMs - minutes * 60_000).toISOString(),
    sources: [{ id: "rain" as const, lastSuccessAt: null, failing }],
  });

  it("says nothing about a recent collection", () => {
    expect(rainNote(data(10), false, nowMs)).toBeNull();
  });

  it("says how old an old collection is, aloud without the age", () => {
    for (const failed of [false, true])
      expect(rainNote(data(120), failed, nowMs)).toEqual({
        text: "Chuva desatualizada: última coleta há 2 h.",
        spoken: "Chuva desatualizada.",
      });
  });

  it("says when a refresh or a collection failed", () => {
    const note = {
      text: "A última atualização falhou. Chuva de há 10 min.",
      spoken: "A última atualização da chuva falhou.",
    };
    expect(rainNote(data(10), true, nowMs)).toEqual(note);
    expect(rainNote(data(10, true), false, nowMs)).toEqual(note);
  });
});
