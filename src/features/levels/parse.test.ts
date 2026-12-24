import { describe, expect, it } from "bun:test";
import levels1 from "./fixtures/levels-1h.json";
import levels3 from "./fixtures/levels-3h.json";
import levels24 from "./fixtures/levels-24h.json";
import state1 from "./fixtures/state-1h.json";
import state3 from "./fixtures/state-3h.json";
import state24 from "./fixtures/state-24h.json";
import { levelUrl, parseLevels } from "./parse";

const real = { 1: levels1, 3: levels3, 24: levels24 };

/** One São Paulo level station as SIBH sends it. */
const station = (over: Record<string, unknown> = {}) => ({
  station_prefix_id: "1",
  station_name: "Teste",
  station_owner: "SAISP",
  cod_ibge: "3550308",
  latitude: "-23.55",
  longitude: "-46.63",
  measurement_gap: 10,
  qtd: "6",
  value: 72000,
  min_value: 71990,
  max_value: 72010,
  max_date: "2026-12-23T20:40:00.000Z",
  ...over,
});
type Part = Record<string, unknown>;
const raw = (w: { h1?: Part[]; h3?: Part[]; h24?: Part[] }) => ({
  1: { measurements: (w.h1 ?? [{}]).map(station) },
  3: { measurements: (w.h3 ?? [{ qtd: "18" }]).map(station) },
  24: { measurements: (w.h24 ?? [{ qtd: "144" }]).map(station) },
});
const ids = (h24: Part[]) => parseLevels(raw({ h24 })).map((s) => s.id);

describe("levelUrl", () => {
  it("asks for level stations over the window", () => {
    expect(levelUrl(3)).toBe(
      "https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=1&hours=3",
    );
  });
});

describe("parseLevels", () => {
  const stations = parseLevels(real);
  const byId = new Map(stations.map((s) => [s.id, s]));

  it("keeps the whole state, without misplaced stations", () => {
    const state = parseLevels({ 1: state1, 3: state3, 24: state24 });
    // Not 14949, 33 km from its city, nor 35768, in Paraná.
    expect(state.map((s) => [s.id, s.city]).sort()).toEqual([
      ["277", "Ilha Solteira"],
      ["33577", "Nazaré Paulista"],
      ["35760", "Pedreira"],
      ["841", "Piracicaba"],
    ]);
  });

  it("reads a station", () => {
    expect(byId.get("33767")).toEqual({
      id: "33767",
      name: "São Paulo (Rio Tamanduateí - Mercado Municipal)",
      owner: "SAISP",
      city: "São Paulo",
      lat: -23.542365,
      lon: -46.629651,
      gap: 10,
      lastAt: expect.any(Date),
      trend: "rising",
      changeCm: 95,
    });
  });

  it("reads a falling level", () => {
    expect(byId.get("109")).toMatchObject({ trend: "falling", changeCm: -14 });
  });

  it("hides the centimetres of a station with a local reference", () => {
    expect(byId.get("60")).toMatchObject({ trend: "steady", changeCm: null });
    expect(byId.get("52")).toMatchObject({ trend: "steady", changeCm: null });
  });

  it("shows centimetres for heights above sea level only", () => {
    const read = (value: number) => {
      const [s] = parseLevels(raw({ h24: [{ value }] }));
      return [s?.trend, s?.changeCm];
    };
    // Ilha Solteira's dam sends 32,613: 326 m.
    expect([9_999, 10_000, 32_613, 200_000, 200_001].map(read)).toEqual([
      ["steady", null],
      ["steady", 0],
      ["steady", 0],
      ["steady", 0],
      ["steady", null],
    ]);
  });

  it("never gives a negative zero", () => {
    const [s] = parseLevels(raw({ h1: [{ value: 71999.9 }] }));
    expect(Object.is(s?.changeCm, 0)).toBe(true);
  });

  it("gives no trend to a station silent in the last hour", () => {
    expect(byId.get("828")).toMatchObject({ trend: null, changeCm: null });
    expect(byId.get("92")).toMatchObject({ trend: null, changeCm: null });
  });

  it("gives no trend to a station that reports in metres", () => {
    for (const id of ["33578", "33580", "33577", "35760"]) {
      const same = [{ station_prefix_id: id, value: 1.07 }];
      const [s] = parseLevels(
        raw({ h1: same, h3: [{ ...same[0], qtd: "18" }], h24: same }),
      );
      expect(s).toMatchObject({ trend: null, changeCm: null });
    }
  });

  it("gives no trend to a sensor that jumped", () => {
    const [s] = parseLevels(raw({ h1: [{ value: 75000 }] }));
    expect(s).toMatchObject({ trend: null, changeCm: null });
  });

  it("uses the newest reading time", () => {
    const [s] = parseLevels(
      raw({ h1: [{ max_date: "2026-12-23T20:50:00.000Z" }] }),
    );
    expect(s?.lastAt.toISOString()).toBe("2026-12-23T20:50:00.000Z");
  });

  it("merges one sensor listed twice, keeping the lower id", () => {
    expect(
      ids([{ station_prefix_id: "1000" }, { station_prefix_id: "999" }]),
    ).toEqual(["999"]);
  });

  it("merges through floating-point noise", () => {
    expect(
      ids([
        { station_prefix_id: "1", value: 73870.58437499998 },
        { station_prefix_id: "2", value: 73870.58437500002 },
      ]),
    ).toEqual(["1"]);
  });

  it("keeps sensors that differ or stand more than 1 km apart", () => {
    const other = (over: Part) =>
      ids([{ station_prefix_id: "1" }, { station_prefix_id: "2", ...over }])
        .length;
    expect(other({ latitude: "-23.558" })).toBe(1);
    expect(other({ latitude: "-23.560" })).toBe(2);
    expect(other({ value: 72000.1 })).toBe(2);
    expect(other({ min_value: 71990.1 })).toBe(2);
    expect(other({ max_value: 72010.1 })).toBe(2);
  });

  it("throws when the response changes shape", () => {
    expect(() => parseLevels({ ...real, 3: { data: [] } })).toThrow();
    expect(() => parseLevels({ ...real, 1: "<html>" })).toThrow();
  });

  it("throws when any window has no station in the state", () => {
    for (const window of ["h1", "h3", "h24"])
      expect(() => parseLevels(raw({ [window]: [] }))).toThrow(
        "no stations in the state",
      );
  });

  it("drops one malformed or misplaced station, but not most of them", () => {
    const good = [
      { station_prefix_id: "1" },
      { station_prefix_id: "2", value: 73000 },
      { station_prefix_id: "3", value: 74000 },
    ];
    expect(
      ids([
        ...good,
        { station_prefix_id: "4", qtd: null },
        { station_prefix_id: "5", latitude: "0" },
      ]),
    ).toEqual(["1", "2", "3"]);
    expect(() => ids([{}, { min_value: null }, { max_value: "x" }])).toThrow(
      "malformed",
    );
  });
});
