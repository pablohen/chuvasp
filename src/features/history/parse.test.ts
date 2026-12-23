import { describe, expect, it } from "bun:test";
import level from "./fixtures/level.json";
import rain from "./fixtures/rain.json";
import { historyUrl, parseHistory } from "./parse";

const NOW = new Date("2026-12-23T20:47:12.000Z");
const row = (date: string, value: unknown) => ({ date, value });
const hours = (raw: unknown, kind: "rain" | "level" = "rain") =>
  new Map(parseHistory(raw, kind, NOW).map((p) => [p.at, p.value]));

describe("historyUrl", () => {
  it("asks for whole hours, from 23 hours before the current one", () => {
    const url = new URL(historyUrl("33706", NOW));
    expect(url.origin + url.pathname).toBe(
      "https://cth.daee.sp.gov.br/sibh/api/v2/measurements",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      "station_prefix_ids[]": "33706",
      start_date: "2026-12-22T21:00:00.000Z",
      end_date: "2026-12-23T20:47:12.000Z",
      group_type: "hour",
    });
  });
});

describe("parseHistory", () => {
  it("gives 24 hours, oldest first, ending with the current one", () => {
    const points = parseHistory(rain, "rain", NOW);
    expect(points).toHaveLength(24);
    expect(points[0]).toEqual({ at: "2026-12-22T21:00:00.000Z", value: 0.3 });
    expect(points[22]?.value).toBe(37.3);
    expect(points[23]).toEqual({ at: "2026-12-23T20:00:00.000Z", value: 1.3 });
    const times = points.map((p) => Date.parse(p.at));
    expect(
      times.every((t, i) => !i || t - (times[i - 1] ?? 0) === 3600_000),
    ).toBe(true);
  });

  it("leaves an hour without a row as null, not 0", () => {
    const cut = {
      measurements: rain.measurements.filter((m) => m.date !== "2026/12/23 10"),
    };
    expect(hours(cut).get("2026-12-23T10:00:00.000Z")).toBeNull();
    expect(hours(cut).get("2026-12-23T11:00:00.000Z")).toBe(0);
  });

  it("drops impossible rain", () => {
    const got = hours({
      measurements: [
        row("2026/12/23 20", 200),
        row("2026/12/23 19", 200.1),
        row("2026/12/23 18", -1),
      ],
    });
    expect(got.get("2026-12-23T20:00:00.000Z")).toBe(200);
    expect(got.get("2026-12-23T19:00:00.000Z")).toBeNull();
    expect(got.get("2026-12-23T18:00:00.000Z")).toBeNull();
  });

  it("gives levels as the change since the first known hour", () => {
    const points = parseHistory(level, "level", NOW);
    expect(points[0]?.value).toBe(0);
    expect(points[1]?.value).toBe(11.8);
    expect(points[23]?.value).toBe(-22.4);

    const gap = hours(
      { measurements: [row("2026/12/23 20", -45), row("2026/12/23 18", -50)] },
      "level",
    );
    expect(gap.get("2026-12-23T17:00:00.000Z")).toBeNull();
    expect(gap.get("2026-12-23T18:00:00.000Z")).toBe(0);
    expect(gap.get("2026-12-23T19:00:00.000Z")).toBeNull();
    expect(gap.get("2026-12-23T20:00:00.000Z")).toBe(5);
  });

  it("takes an empty list as a silent station", () => {
    const points = parseHistory({ measurements: [] }, "rain", NOW);
    expect(points).toHaveLength(24);
    expect(points.every((p) => p.value === null)).toBe(true);
  });

  it("throws on a changed shape", () => {
    for (const raw of [
      {},
      [],
      { measurements: [row("2026-12-23T20:00", 1)] },
      { measurements: [row("2026/12/23 20", "1")] },
      // Readable rows, none of them in the hours asked for.
      { measurements: [row("2026/11/01 20", 1)] },
    ])
      expect(() => parseHistory(raw, "rain", NOW)).toThrow();
  });

  it("puts up with one bad row among good ones", () => {
    const got = hours({
      measurements: [
        row("2026/12/23 20", 1),
        row("2026/12/23 19", null),
        row("2026/12/23 18", 2),
      ],
    });
    expect(got.get("2026-12-23T19:00:00.000Z")).toBeNull();
    expect(got.get("2026-12-23T18:00:00.000Z")).toBe(2);
  });
});
