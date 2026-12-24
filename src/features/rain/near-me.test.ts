import { describe, expect, it } from "bun:test";
import type { CityShapes } from "../area/shapes";
import { resolveNearMe } from "./near-me";
import type { Flood, Station } from "./schemas";

const shapes: CityShapes = await Bun.file("public/city-shapes.json").json();
const NOW = Date.parse("2026-12-22T21:00:00Z");
const SE = { lat: -23.5503, lon: -46.6339 };
/** Stations going north from Sé, about 1.1 km apart, listed farthest first. */
const stations: Station[] = [7, 6, 5, 4, 3, 2, 1].map((n) => ({
  id: String(n),
  name: "Teste",
  owner: "SAISP",
  city: "São Paulo",
  lat: SE.lat + n / 100,
  lon: SE.lon,
  gap: 10,
  lastAt: "2026-12-22T21:00:00.000Z",
  h1: 0,
  h6: 0,
  h24: 0,
}));

const flood = (id: string, place: Flood["place"], rest = {}): Flood => ({
  id,
  day: "2026-12-22",
  zone: "Centro",
  district: "Sé",
  street: "R TESTE",
  direction: null,
  reference: null,
  startsAt: "2026-12-22T20:00:00.000Z",
  endsAt: null,
  open: true,
  passable: false,
  place,
  ...rest,
});
const point = (north: number): Flood["place"] => ({
  precision: "intersection",
  at: [SE.lon, SE.lat + north],
});

describe("floods near me", () => {
  const near = (floods: Flood[]) => {
    const result = resolveNearMe(SE, stations, shapes, floods, NOW);
    if (result.kind !== "ok") throw new Error(result.text);
    return result;
  };

  it("measures to the nearest point of a line, not to its ends", () => {
    // Passes 0.01 degree north of Sé; its ends are 10 km away.
    const lines: [number, number][][] = [
      [
        [SE.lon - 0.1, SE.lat + 0.01],
        [SE.lon + 0.1, SE.lat + 0.01],
      ],
      [
        [SE.lon, SE.lat + 0.2],
        [SE.lon, SE.lat + 0.3],
      ],
    ];
    const { floods } = near([
      flood("point", point(0.02)),
      flood("street", { precision: "street", lines }),
    ]);
    expect(floods.map((f) => f.flood.id)).toEqual(["street", "point"]);
    expect(floods[0]?.km).toBeCloseTo(1.112, 2);
    expect(floods[1]?.km).toBeCloseTo(2.224, 2);
  });

  it("skips floods with no place, but counts them", () => {
    const result = near([
      flood("none", { precision: "none" }),
      flood("point", point(0.01)),
    ]);
    expect(result.floods.map((f) => f.flood.id)).toEqual(["point"]);
    expect(result.unplaced).toBe(1);
  });

  it("lists 5, and ended ones never push out an active one", () => {
    const endsAt = "2026-12-22T20:30:00.000Z";
    const result = near([
      flood("ended", point(0.001), { open: false, endsAt }),
      flood("ended, no place", { precision: "none" }, { open: false, endsAt }),
      ...[6, 5, 4, 3, 2, 1].map((n) => flood(String(n), point(n / 100))),
    ]);
    expect(result.floods.map((f) => f.flood.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
    expect(result.unplaced).toBe(0);
    expect(result.more).toEqual({ active: 1, unknown: 0 });
  });

  it("puts the closest flood first, active or not, and counts what it leaves out", () => {
    const open = { startsAt: "2026-12-21T20:00:00.000Z", day: "2026-12-21" };
    const soon = "2026-12-22T21:30:00.000Z";
    const result = near([
      ...[1, 2, 3].map((n) => flood(`old ${n}`, point(n / 1000), open)),
      ...[1, 2, 3].map((n) => flood(`new ${n}`, point(n / 10))),
      flood("ends soon", point(0.05), { endsAt: soon }),
    ]);
    expect(result.floods.map((f) => f.flood.id)).toEqual([
      "old 1",
      "old 2",
      "old 3",
      "ends soon",
      "new 1",
    ]);
    expect(result.more).toEqual({ active: 2, unknown: 0 });
  });
});

describe("resolveNearMe", () => {
  it("lists the 5 nearest stations, closest first", () => {
    const result = resolveNearMe(SE, stations, shapes);
    if (result.kind !== "ok") throw new Error(result.text);
    expect(result.at).toEqual(SE);
    expect(result.stations.map((n) => n.station.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
  });

  const RIO = { lat: -22.9, lon: -43.2 };

  it("says so when the visitor is outside the state", () => {
    expect(resolveNearMe(RIO, stations, shapes)).toEqual({
      kind: "message",
      text: "Você parece estar fora do estado de São Paulo.",
    });
  });

  it("claims nothing about the place without the borders", () => {
    const result = resolveNearMe(RIO, stations, null);
    expect(result).toMatchObject({ kind: "ok", cities: [], scope: "state" });
  });

  it("knows the visitor's city and region", () => {
    // The nearest station is always 11 km away.
    const at = (lat: number, lon: number) => {
      const here = stations.map((s) => ({ ...s, lat: lat + 0.1, lon }));
      const result = resolveNearMe({ lat, lon }, here, shapes);
      return result.kind === "ok" && [result.cities[0], result.scope];
    };
    expect(at(-22.906, -47.061)).toEqual(["3509502", "campinas"]);
    expect(at(-22.315, -49.061)).toEqual(["3506003", "bauru"]);
    expect(at(-23.96, -46.333)).toEqual(["3548500", "santos"]);
    expect(at(-23.186, -46.884)).toEqual(["3525904", "campinas"]);
    expect(at(-23.532, -45.846)).toEqual(["3545001", "grande-sao-paulo"]);
  });

  it("says when the nearest station is too far to tell", () => {
    const far = (km: number) => {
      const lat = SE.lat + km / 111.195;
      const here = stations.map((s) => ({ ...s, lat }));
      const result = resolveNearMe(SE, here, shapes);
      return result.kind === "ok" && result.far;
    };
    expect(far(14.9)).toBe(false);
    expect(far(15.1)).toBe(true);
  });

  it("accepts someone beside a station on the border", () => {
    const border = { lat: -22.9, lon: -44.0 };
    const here = stations.map((s) => ({ ...s, ...border }));
    expect(resolveNearMe(border, here, shapes).kind).toBe("ok");
  });

  it("explains a refused location", () => {
    expect(resolveNearMe({ errorCode: 1 }, stations, null)).toEqual({
      kind: "message",
      text: "Localização não autorizada. O mapa continua como estava.",
    });
  });

  it("explains an unavailable location or a timeout", () => {
    for (const errorCode of [2, 3] as const)
      expect(resolveNearMe({ errorCode }, stations, null)).toEqual({
        kind: "message",
        text: "Não foi possível obter sua localização. Tente de novo.",
      });
  });

  it("waits for the readings", () => {
    expect(resolveNearMe(SE, [], shapes)).toEqual({
      kind: "message",
      text: "Os dados ainda não carregaram.",
    });
  });
});
