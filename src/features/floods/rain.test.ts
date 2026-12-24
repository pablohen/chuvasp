import { describe, expect, test } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import { HOUR_MS } from "./days";
import fixture from "./fixtures/readings-2026-12-16.json";
import {
  type Gauge,
  gaugesFor,
  parseReadings,
  rainNear,
  type Reading,
  readingsUrl,
  trusted,
} from "./rain";

/** Rua Getulina, 16 December at 09:00 in Brasília. */
const getulina: Flood = {
  id: "2026-12-16|RUA GETULINA|AMBOS|RUA BELMIRO VALVERDE|09:00",
  day: "2026-12-16",
  zone: "Zona Leste",
  district: "Guaianases",
  street: "RUA GETULINA",
  direction: "AMBOS",
  reference: "RUA BELMIRO VALVERDE",
  startsAt: "2026-12-16T12:00:00.000Z",
  endsAt: "2026-12-16T15:00:00.000Z",
  open: false,
  passable: false,
  place: { precision: "intersection", at: [-46.41099, -23.54218] },
};

/** A gauge `km` north of Rua Getulina's flood. */
const gauge = (id: string, km: number, owner = "SAISP"): Gauge => ({
  id,
  name: `Estação ${id}`,
  owner,
  lat: -23.54218 + km / 111.195,
  lon: -46.41099,
});

const ids = (near: { gauge: Gauge }[]) => near.map((n) => n.gauge.id);

describe("gaugesFor", () => {
  test("takes the three nearest, nearest first", () => {
    const gauges = [2.5, 1, 2, 0.5].map((km) => gauge(`${km}`, km));
    const near = gaugesFor(getulina, gauges);
    expect(ids(near)).toEqual(["0.5", "1", "2"]);
    expect(near[0]?.km).toBeCloseTo(0.5, 2);
  });

  test("only SAISP, SP ÁGUAS and SABESP speak for a flood", () => {
    const near = gaugesFor(getulina, [
      gauge("cemaden", 0.1, "CEMADEN"),
      gauge("inmet", 0.2, "INMET"),
      gauge("saisp", 1, "SAISP"),
      gauge("aguas", 2, "SP ÁGUAS"),
      gauge("sabesp", 2.5, "SABESP"),
    ]);
    expect(ids(near)).toEqual(["saisp", "aguas", "sabesp"]);
  });

  test("ignores anything over 3 km", () => {
    const near = gaugesFor(getulina, [gauge("in", 2.99), gauge("out", 3.01)]);
    expect(ids(near)).toEqual(["in"]);
  });

  test("has none for an unplaced flood", () => {
    const unplaced: Flood = { ...getulina, place: { precision: "none" } };
    expect(gaugesFor(unplaced, [gauge("a", 0.1)])).toEqual([]);
  });
});

test("readingsUrl asks for the raw readings of each station", () => {
  const url = new URL(
    readingsUrl(
      ["886", "860"],
      new Date("2026-12-16T03:00:00Z"),
      new Date("2026-12-17T04:00:00Z"),
    ),
  );
  expect(url.origin + url.pathname).toBe(
    "https://cth.daee.sp.gov.br/sibh/api/v2/measurements",
  );
  expect(url.searchParams.getAll("station_prefix_ids[]")).toEqual([
    "886",
    "860",
  ]);
  expect(url.searchParams.get("start_date")).toBe("2026-12-16T03:00:00.000Z");
  expect(url.searchParams.get("end_date")).toBe("2026-12-17T04:00:00.000Z");
  expect(url.searchParams.get("group_type")).toBe("minute");
});

const row = (id: string, value: unknown, date = "2026/12/17 04:00") => ({
  station_prefix_id: id,
  date,
  value,
});

describe("parseReadings", () => {
  test("reads the stamps as UTC", () => {
    const read = parseReadings({ measurements: [row("886", 1.2)] });
    expect(read.get("886")).toEqual([
      { at: Date.parse("2026-12-17T04:00:00Z"), mm: 1.2 },
    ]);
  });

  test("drops a station with a negative value or one over 200", () => {
    const read = parseReadings({
      measurements: [
        row("negative", 1),
        row("negative", -0.2, "2026/12/17 03:50"),
        row("huge", 200.2),
        row("huge", 1, "2026/12/17 03:50"),
        row("edge", 200),
        row("dry", 0),
      ],
    });
    expect([...read.keys()].sort()).toEqual(["dry", "edge"]);
  });

  test("a few malformed rows are skipped", () => {
    const read = parseReadings({
      measurements: [row("886", 1), row("886", null), row("860", 0)],
    });
    expect(read.get("886")).toHaveLength(1);
    expect(read.get("860")).toHaveLength(1);
  });

  test("mostly malformed rows are a failure", () => {
    const measurements = [
      row("886", 1),
      row("886", null),
      row("886", 1, "17/12/2026 04:00"),
    ];
    expect(() => parseReadings({ measurements })).toThrow("2 of 3");
  });

  test("a response without measurements is a failure", () => {
    expect(() => parseReadings({})).toThrow();
    expect(() => parseReadings(null)).toThrow();
  });
});

/** Readings that add up to each total. */
const totals = (all: Record<string, number>) =>
  new Map<string, Reading[]>(
    Object.entries(all).map(([id, mm]) => [
      id,
      [
        { at: 0, mm: mm / 2 },
        { at: 1, mm: mm / 2 },
      ],
    ]),
  );

describe("trusted", () => {
  const kept = (all: Record<string, number>) => [
    ...trusted(totals(all)).keys(),
  ];

  test("drops a gauge stuck near zero among wet ones", () => {
    expect(kept({ stuck: 0.9, a: 10, b: 10, c: 40 })).toEqual(["a", "b", "c"]);
  });

  test("keeps one with 10% of the others' median", () => {
    expect(kept({ low: 2, a: 20, b: 20, c: 20 })).toContain("low");
  });

  test("keeps all when the others were hardly wet", () => {
    expect(kept({ dry: 0, a: 9, b: 9.8, c: 30 })).toContain("dry");
  });

  test("keeps all with fewer than 3 others", () => {
    expect(kept({ dry: 0, a: 50, b: 60 })).toEqual(["dry", "a", "b"]);
  });
});

/** Readings at these minutes from the flood's start. */
const at = (flood: Flood, ...rows: [number, number][]): Reading[] =>
  rows.map(([minutes, mm]) => ({
    at: Date.parse(flood.startsAt) + minutes * 60_000,
    mm,
  }));

/** Every 10th minute from `first` to `last`. */
const every10 = (first: number, last: number) =>
  Array.from({ length: (last - first) / 10 + 1 }, (_, i) => first + i * 10);

describe("rainNear", () => {
  const near = [
    { gauge: gauge("first", 0.5), km: 0.5 },
    { gauge: gauge("second", 1), km: 1 },
  ];
  const wet: [number, number][] = [
    [-90, 1],
    [-30, 2],
    [30, 3],
  ];

  test("sums from 2 h before, excluded, to 1 h after, included", () => {
    const inside = every10(-110, 60).map((m): [number, number] => [
      m,
      m === -110 ? 1 : m === 0 ? 2 : m === 60 ? 4 : 0,
    ]);
    const readings = new Map([
      ["first", at(getulina, [-120, 100], ...inside, [70, 100])],
    ]);
    expect(rainNear(getulina, near, readings)).toEqual({
      station: "Estação first",
      km: 0.5,
      from: "2026-12-16T10:00:00.000Z",
      to: "2026-12-16T13:00:00.000Z",
      mm: 7,
    });
  });

  test("a flood at 00:20 uses the day before's readings", () => {
    const early: Flood = { ...getulina, startsAt: "2026-12-16T03:20:00.000Z" };
    const readings = new Map([
      [
        "first",
        [
          { at: Date.parse("2026-12-16T02:00:00Z"), mm: 5 },
          { at: Date.parse("2026-12-16T03:00:00Z"), mm: 6 },
          { at: Date.parse("2026-12-16T04:00:00Z"), mm: 7 },
        ],
      ],
    ]);
    expect(rainNear(early, near, readings)?.mm).toBe(18);
  });

  test.each([0, 1, 2])("skips a gauge with nothing in hour %i", (hour) => {
    const readings = new Map([
      ["first", at(getulina, ...wet.filter((_, i) => i !== hour))],
      ["second", at(getulina, ...wet)],
    ]);
    expect(rainNear(getulina, near, readings)?.station).toBe("Estação second");
  });

  const second = at(getulina, ...wet);
  /** A reading of 1 mm every 10 minutes. */
  const regular = (minutes: number[]) =>
    at(getulina, ...minutes.map((m): [number, number] => [m, 1]));

  test("skips a 10-minute gauge with 1 reading an hour", () => {
    const patchy = [...every10(-360, -120), -90, -30, 30, ...every10(70, 360)];
    const readings = new Map([
      ["first", regular(patchy)],
      ["second", second],
    ]);
    expect(rainNear(getulina, near, readings)?.station).toBe("Estação second");
  });

  test("counts a 10-minute gauge with one reading missing", () => {
    const minutes = every10(-110, 60).filter((m) => m !== 0);
    const readings = new Map([["first", regular(minutes)]]);
    expect(rainNear(getulina, near, readings)?.mm).toBe(17);
  });

  test("needs 80% of the readings the spacing promises", () => {
    const short = (missing: number) =>
      new Map([["first", regular(every10(-110, 60).toSpliced(4, missing))]]);
    expect(rainNear(getulina, near, short(3))?.mm).toBe(15);
    expect(rainNear(getulina, near, short(4))).toBeNull();
  });

  test("counts an hourly gauge with its 3 readings", () => {
    // Newest first, as SIBH sends them.
    const readings = new Map([["first", second.toReversed()]]);
    expect(rainNear(getulina, near, readings)?.mm).toBe(6);
  });

  test("is null without a gauge to use", () => {
    expect(rainNear(getulina, near, new Map())).toBeNull();
    expect(rainNear(getulina, [], new Map())).toBeNull();
    const short = new Map([["first", at(getulina, [-90, 1], [-30, 1])]]);
    expect(rainNear(getulina, near, short)).toBeNull();
  });

  test("a dry gauge gives 0, not nothing", () => {
    const readings = new Map([
      ["first", at(getulina, [-90, 0], [-30, 0], [30, 0])],
    ]);
    expect(rainNear(getulina, near, readings)?.mm).toBe(0);
  });

  test("Rua Getulina's rain, from SIBH's readings", () => {
    const gauges: Gauge[] = [
      {
        id: "35461",
        name: "São Paulo (Núcleo Itam Biacica)",
        owner: "SAISP",
        lat: -23.488767,
        lon: -46.402684,
      },
      {
        id: "860",
        name: "São Paulo (Córrego Itaquera Mirim Montante)",
        owner: "SAISP",
        lat: -23.545314,
        lon: -46.402286,
      },
      {
        id: "886",
        name: "São Paulo (Córrego Itaquera Mirim 1)",
        owner: "SAISP",
        lat: -23.540698,
        lon: -46.41726,
      },
    ];
    const readings = trusted(parseReadings(fixture));
    const rain = rainNear(getulina, gaugesFor(getulina, gauges), readings);
    // 10:10Z to 13:00Z: 0 until 11:40, then
    // 1.2 + 10.2 + 9 + 1.8 + 14 + 14.6 + 7.8 + 4.6.
    expect(rain).toMatchObject({
      station: "São Paulo (Córrego Itaquera Mirim 1)",
      from: "2026-12-16T10:00:00.000Z",
      to: new Date(Date.parse(getulina.startsAt) + HOUR_MS).toISOString(),
      mm: 63.2,
    });
    expect(rain?.km).toBeCloseTo(0.66, 2);
  });
});
