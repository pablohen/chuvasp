import { describe, expect, it } from "bun:test";
import sibh1 from "./fixtures/sibh-1h.json";
import sibh6 from "./fixtures/sibh-6h.json";
import sibh24 from "./fixtures/sibh-24h.json";
import state1 from "./fixtures/state-1h.json";
import state6 from "./fixtures/state-6h.json";
import state24 from "./fixtures/state-24h.json";
import { correctInmet, parseRain, rainUrl } from "./sibh";

const real = { 1: sibh1, 6: sibh6, 24: sibh24 };

/** One São Paulo station as SIBH sends it. */
const station = (over: Record<string, unknown> = {}) => ({
  station_prefix_id: "1",
  station_name: "Teste",
  station_owner: "SAISP",
  cod_ibge: "3550308",
  latitude: "-23.55",
  longitude: "-46.63",
  measurement_gap: 10,
  value: 1,
  max_date: "2026-12-22T21:00:00.000Z",
  ...over,
});
type Part = Record<string, unknown>;
const raw = (w: { h1?: Part[]; h6?: Part[]; h24?: Part[] }) => ({
  1: { measurements: (w.h1 ?? [{}]).map(station) },
  6: { measurements: (w.h6 ?? [{}]).map(station) },
  24: { measurements: (w.h24 ?? []).map(station) },
});
const one = (value1: number, value6: number, value24: number) =>
  parseRain(
    raw({
      h1: [{ value: value1 }],
      h6: [{ value: value6 }],
      h24: [{ value: value24 }],
    }),
  )[0];

describe("rainUrl", () => {
  it("asks for rain stations over the window", () => {
    expect(rainUrl(6)).toBe(
      "https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=6",
    );
  });
});

describe("parseRain", () => {
  const stations = parseRain(real);
  const byId = new Map(stations.map((s) => [s.id, s]));

  it("keeps each station once", () => {
    expect(byId.size).toBe(stations.length);
  });

  it("keeps the whole state, and nothing outside it", () => {
    const state = parseRain({ 1: state1, 6: state6, 24: state24 });
    // Not Extrema (9), in Minas Gerais, nor 15264, 59 km from its city.
    expect(state.map((s) => [s.id, s.city]).sort()).toEqual([
      ["136", "São Paulo"],
      ["186", "Campinas"],
      ["377", "Campinas"],
      ["445", "Piracicaba"],
    ]);
  });

  it("merges the three windows by station", () => {
    const s = byId.get("200");
    expect(s?.h1).toBe(7.2);
    expect(s?.h6).toBe(7.2);
    expect(s?.h24).toBe(9.8);
    expect(s?.city).toBe("Osasco");
  });

  it("rounds away SIBH's floating-point noise", () => {
    expect(byId.get("920")?.h1).toBe(1.4);
  });

  it("marks a station silent in the last hour as null, not zero", () => {
    expect(byId.get("96")?.h1).toBeNull();
    expect(byId.get("96")?.h24).toBe(11.8);
  });

  it("keeps a reported zero", () => {
    expect(byId.get("27")?.h1).toBe(0);
  });

  it("parses positions and the newest reading time", () => {
    const [s] = parseRain(
      raw({
        h1: [{ max_date: "2026-12-22T21:00:00.000Z" }],
        h6: [{ max_date: "2026-12-22T20:50:00.000Z" }],
        h24: [{ max_date: "2026-12-22T20:50:00.000Z" }],
      }),
    );
    expect([s?.lat, s?.lon]).toEqual([-23.55, -46.63]);
    expect(s?.lastAt.toISOString()).toBe("2026-12-22T21:00:00.000Z");
  });

  it("gives daily stations a 24-hour total only", () => {
    expect(byId.get("29162")).toMatchObject({ h1: null, h6: null, h24: 1.2 });
  });

  it("treats impossible totals as missing", () => {
    expect(one(201, 401, 701)).toMatchObject({ h1: null, h6: null, h24: null });
    expect(one(-1, -1, -1)).toMatchObject({ h1: null, h6: null, h24: null });
    expect(one(200, 400, 700)).toMatchObject({ h1: 200, h6: 400, h24: 700 });
  });

  it("distrusts the longer windows that contain an impossible total", () => {
    expect(one(350, 350, 350)).toMatchObject({ h1: null, h6: null, h24: null });
    expect(one(10, 450, 450)).toMatchObject({ h1: 10, h6: null, h24: null });
  });

  it("does not judge a once-a-day total by the shorter limits", () => {
    const daily = [{ measurement_gap: 1440, value: 250 }];
    const [s] = parseRain(raw({ h1: daily, h6: daily, h24: daily }));
    expect(s).toMatchObject({ h1: null, h6: null, h24: 250 });
  });

  it("throws when any window has no station in the state", () => {
    const full = { h1: [{}], h6: [{}], h24: [{}] };
    for (const window of ["h1", "h6", "h24"])
      expect(() => parseRain(raw({ ...full, [window]: [] }))).toThrow(
        "no stations in the state",
      );
  });

  it("throws when the response changes shape", () => {
    expect(() => parseRain({ ...real, 6: { data: [] } })).toThrow();
    expect(() => parseRain({ ...real, 1: "<html>" })).toThrow();
  });

  it("drops one malformed station and keeps the rest", () => {
    const parsed = parseRain(
      raw({
        h24: [
          { station_prefix_id: "1" },
          { station_prefix_id: "2" },
          { station_prefix_id: "3", latitude: null },
        ],
      }),
    );
    expect(parsed.map((s) => s.id)).toEqual(["1", "2"]);
  });

  it("drops a station placed far from its city", () => {
    const parsed = parseRain(
      raw({
        h24: [
          { station_prefix_id: "1" },
          { station_prefix_id: "2" },
          { station_prefix_id: "3", latitude: "-235.5" },
          { station_prefix_id: "4", latitude: "0", longitude: "0" },
          // In Campinas, but it says São Paulo.
          { station_prefix_id: "5", latitude: "-22.9", longitude: "-47.06" },
          { station_prefix_id: "6" },
          { station_prefix_id: "7" },
        ],
      }),
    );
    expect(parsed.map((s) => s.id)).toEqual(["1", "2", "6", "7"]);
  });

  it("throws when most stations are malformed", () => {
    expect(() =>
      parseRain(
        raw({
          h24: [
            { station_prefix_id: "1" },
            { station_prefix_id: "2", value: "x" },
            { station_prefix_id: "3", value: "x" },
          ],
        }),
      ),
    ).toThrow("malformed");
  });
});

describe("correctInmet", () => {
  const NOW = new Date("2026-12-24T16:20:00Z");
  const inmet = { station_prefix_id: "2", station_owner: "INMET" };
  const usual = (max_date: string) =>
    parseRain(
      raw({
        h1: [{ value: 5 }],
        h6: [{ value: 5 }, { ...inmet, value: 1, max_date }],
        h24: [{ value: 5 }, { ...inmet, value: 2, max_date }],
      }),
    );
  /** The windows that end 3 hours ago by SIBH's stamps. */
  const late = (max_date: string) =>
    parseRain(
      raw({
        h1: [{ value: 99 }, { ...inmet, value: 7, max_date }],
        h6: [{ value: 99 }, { ...inmet, value: 8, max_date }],
        h24: [{ value: 99 }, { ...inmet, value: 9, max_date }],
      }),
    );
  const fixed = (max_date: string) =>
    correctInmet(usual(max_date), late(max_date), NOW);
  const byId = (max_date: string, id: string) =>
    fixed(max_date).find((s) => s.id === id);

  it("gives INMET's stations their real time and totals", () => {
    expect(byId("2026-12-24T13:00:00.000Z", "2")).toMatchObject({
      h1: 7,
      h6: 8,
      h24: 9,
      lastAt: new Date("2026-12-24T16:00:00Z"),
      early: true,
    });
  });

  it("leaves the other stations alone", () => {
    const at = "2026-12-24T13:00:00.000Z";
    expect(fixed(at)).toHaveLength(2);
    expect(byId(at, "1")).toEqual(usual(at)[0]);
  });

  it("stops once SIBH stamps INMET's readings correctly", () => {
    const at = "2026-12-24T16:00:00.000Z";
    expect(fixed(at)).toEqual(usual(at));
  });

  it("isn't misled by a reading stamped exactly 3 hours ago", () => {
    const at = "2026-12-24T13:20:01.000Z";
    expect(byId(at, "2")).toMatchObject({ early: true });
  });
});
