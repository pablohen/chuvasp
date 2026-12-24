import { describe, expect, it } from "bun:test";
import { addUp, type DayTotal, dayWindows, parseDay } from "./days";
import long from "./fixtures/sibh-long.json";
import short from "./fixtures/sibh-short.json";

type Fields = Partial<
  Record<"value" | "min_value" | "max_value" | "measurement_gap", number>
> & { qtd?: string };
const BASE = long.measurements[0] as (typeof long.measurements)[number];

/** A window with station "3" reporting these fields. */
const window = (fields: Fields) => ({
  measurements: [{ ...BASE, ...fields }],
});
const total = (a: Fields, b: Fields) =>
  parseDay([
    window({ value: 30, qtd: "156", min_value: 0, max_value: 2, ...a }),
    window({ value: 5, qtd: "12", min_value: 0, max_value: 2, ...b }),
  ]);

/**
 * The day's five windows, for a station with these readings in each quarter of
 * the day and 12 since. `fields` changes the window at the day's noon.
 */
const quarters = (gap: number, readings: number[], noon: Fields = {}) =>
  parseDay(
    [0, 1, 2, 3, 4].map((i) =>
      window({
        value: i === 4 ? 5 : 30,
        qtd: String(readings.slice(i).reduce((a, b) => a + b, 12)),
        min_value: 0,
        max_value: 2,
        measurement_gap: gap,
        ...(i === 2 && noon),
      }),
    ),
  );

describe("dayWindows", () => {
  const hours = (early?: boolean) =>
    dayWindows("2026-12-24", new Date("2026-12-25T05:00:00Z"), early).map(
      (h) => Math.round((h - 2 / 60) * 1e6) / 1e6,
    ); // 02:00

  it("starts a window at each quarter of the Brasília day", () => {
    expect(hours()).toEqual([26, 20, 14, 8, 2]);
  });

  it("covers INMET's day with two windows, 3 hours longer", () => {
    expect(hours(true)).toEqual([29, 5]);
  });
});

describe("parseDay", () => {
  it("subtracts the short window from the long one", () => {
    expect(total({}, {})).toEqual([{ id: "3", mm: 25 }]);
  });

  it("reads real windows, leaving out a station with few readings", () => {
    expect(parseDay([long, short])).toEqual([
      { id: "3", mm: 3.2 },
      { id: "851", mm: 4 },
      { id: "174", mm: 0 },
    ]);
  });

  it("subtracts nothing for a station silent since the day ended", () => {
    const other = window({ value: 5 });
    (other.measurements[0] as typeof BASE).station_prefix_id = "851";
    expect(
      parseDay([window({ value: 30, qtd: "156", max_value: 2 }), other]),
    ).toEqual([{ id: "3", mm: 30 }]);
  });

  it.each([
    [30.000000000000004, 30],
    [30, 30.000000000000004],
  ])("gives 0 for %d − %d", (a, b) => {
    const [reading] = total({ value: a }, { value: b });
    expect(Object.is(reading?.mm, 0)).toBe(true);
  });

  it.each<[string, Fields, Fields]>([
    ["has under 20 readings in the day", { qtd: "30" }, {}],
    ["has a negative reading in the day", { min_value: -1 }, {}],
    ["has a negative reading since", {}, { min_value: -1 }],
    ["has a reading over 200 mm", { max_value: 201 }, {}],
    ["totals over 700 mm", { value: 706 }, {}],
    ["totals under zero", { value: 4 }, {}],
  ])("leaves out a station that %s", (_, a, b) => {
    expect(total(a, b)).toEqual([]);
  });

  it("keeps an hourly station with exactly 20 readings", () => {
    expect(total({ qtd: "32", measurement_gap: 60 }, {})).toHaveLength(1);
  });

  it("subtracts the last of five windows from the first", () => {
    expect(quarters(10, [36, 36, 36, 36])).toEqual([{ id: "3", mm: 25 }]);
  });

  it.each([
    ["an hourly station missing 3 hours at the day's end", 60, [6, 6, 6, 3]],
    ["a 10-minute station with 120 readings", 10, [30, 30, 30, 30]],
    ["a station said to report daily that has 144", 1440, [36, 36, 36, 36]],
  ])("keeps %s", (_, gap, readings) => {
    expect(quarters(gap, readings)).toHaveLength(1);
  });

  it.each([
    ["an hourly station silent for a quarter", 60, [10, 10, 0, 10]],
    ["a station with 2 readings in a quarter", 60, [10, 10, 10, 2]],
    ["a 10-minute station with 100 readings", 10, [25, 25, 25, 25]],
  ])("leaves out %s", (_, gap, readings) => {
    expect(quarters(gap, readings)).toEqual([]);
  });

  it("leaves out a station with a negative reading in a middle window", () => {
    expect(quarters(10, [36, 36, 36, 36], { min_value: -1 })).toEqual([]);
  });

  it("throws on a strange response", () => {
    expect(() => parseDay([{}, short])).toThrow();
    expect(() => parseDay([long, {}, short])).toThrow();
    const nowhere = { measurements: [] };
    expect(() => parseDay([long, nowhere], [26.33333, 2.33333])).toThrow(
      "SIBH 2.3 h",
    );
  });
});

describe("addUp", () => {
  /** Stations in a row, about 1 km apart. */
  const at = new Map(
    ["a", "b", "c", "d"].map((id, i) => [id, { lat: -23, lon: -46 - i / 100 }]),
  );
  const day = (mm: Record<string, number>): DayTotal[] =>
    Object.entries(mm).map(([id, mm]) => ({ id, mm }));
  const suspects = (days: DayTotal[][]) =>
    addUp(days, at)
      .filter((s) => s.suspect)
      .map((s) => s.id);

  it("sums and counts each station's days", () => {
    expect(addUp([day({ a: 0.1, b: 1 }), day({ a: 0.2 })], at)).toEqual([
      { id: "a", mm: 0.3, days: 2, suspect: false },
      { id: "b", mm: 1, days: 1, suspect: false },
    ]);
  });

  it("suspects a station far below its neighbours", () => {
    expect(suspects([day({ a: 3, b: 20, c: 25, d: 30 })])).toEqual(["a"]);
  });

  /** 30 days of each station's rain; a number is the same every day. */
  const month = (mm: Record<string, number | Record<number, number>>) =>
    Array.from({ length: 30 }, (_, i) =>
      Object.entries(mm).flatMap(([id, rain]) => {
        const value = typeof rain === "number" ? rain : rain[i];
        return value === undefined ? [] : [{ id, mm: value }];
      }),
    );

  it("doesn't suspect a gauge because of neighbours with few days", () => {
    // Their 40 mm in one day would be a far higher mean than its 3 mm.
    expect(suspects(month({ a: 3, b: { 4: 40 }, c: { 9: 40 }, d: 3 }))).toEqual(
      [],
    );
  });

  it("suspects a gauge at 0 among three wet ones heard all month", () => {
    expect(suspects(month({ a: 0, b: 3, c: 3, d: 3 }))).toEqual(["a"]);
  });

  it("needs two of the three to speak against a gauge", () => {
    // "a" and "d" are dry, so each has two wet neighbours and a dry one.
    expect(suspects(month({ a: 0, b: 3, c: 3, d: 0 }))).toEqual(["a", "d"]);
    // Here each dry gauge has one wet neighbour and two dry ones.
    expect(suspects(month({ a: 0, b: 3, c: 0, d: 0 }))).toEqual([]);
  });

  it("compares only the days both have", () => {
    // "a" missed the 6 days on which alone it rained around it.
    const days = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [i, i < 6 ? 10 : 0]),
    );
    const heard = Object.fromEntries(
      Array.from({ length: 24 }, (_, i) => [i + 6, 0]),
    );
    expect(suspects(month({ a: heard, b: days, c: days, d: days }))).toEqual(
      [],
    );
  });

  it("passes over a near station heard under 80% of the days", () => {
    const at = new Map(
      ["a", "b", "c", "d", "e"].map((id, i) => [
        id,
        { lat: -23, lon: -46 - i / 100 },
      ]),
    );
    const some = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [i, 0]));
    // With 24 of 30 days "b" counts, and only it and "c" are dry; with 23, "e"
    // takes its place.
    const flags = (n: number) =>
      addUp(month({ a: 0, b: some(n), c: 0, d: 3, e: 3 }), at).find(
        (s) => s.id === "a",
      )?.suspect;
    expect(flags(24)).toBe(false);
    expect(flags(23)).toBe(true);
  });

  it("takes well under a second for a month of the state", () => {
    const ids = Array.from({ length: 1100 }, (_, i) => String(i));
    const places = new Map(
      ids.map((id, i) => [
        id,
        { lat: -25 + (i % 33) / 7, lon: -53 + Math.floor(i / 33) / 4 },
      ]),
    );
    const days = Array.from({ length: 31 }, (_, d) =>
      ids.map((id, i) => ({ id, mm: (i * 7 + d) % 30 })),
    );
    const started = performance.now();
    expect(addUp(days, places)).toHaveLength(1100);
    const ms = performance.now() - started;
    console.log(`addUp, 1100 stations x 31 days: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });

  it("trusts a dry month among dry neighbours", () => {
    expect(suspects([day({ a: 0, b: 2, c: 3, d: 4 })])).toEqual([]);
  });

  it("needs three neighbours to suspect one", () => {
    expect(suspects([day({ a: 0, b: 50, c: 50 })])).toEqual([]);
  });

  it("compares with the three nearest only", () => {
    const more = new Map([...at, ["far", { lat: -20, lon: -50 }]]);
    const days = [day({ a: 3, b: 20, c: 25, d: 30, far: 0 })];
    expect(addUp(days, more).find((s) => s.id === "a")?.suspect).toBe(true);
  });

  it("doesn't judge a station without a position", () => {
    expect(suspects([day({ x: 0, b: 50, c: 50, d: 50 })])).toEqual([]);
  });
});
