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

  it("compares rain per day, over the station's own days", () => {
    const wet = day({ b: 10, c: 10, d: 10 });
    // Two days of 10 mm make 20; a station with one day expects only 10.
    expect(suspects([[...wet, { id: "a", mm: 0 }], wet])).toEqual([]);
    expect(
      suspects([
        [...wet, { id: "a", mm: 0 }],
        [...wet, { id: "a", mm: 0 }],
      ]),
    ).toEqual(["a"]);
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
