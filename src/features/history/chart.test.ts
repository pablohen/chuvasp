import { describe, expect, it } from "bun:test";
import type { HistoryResponse } from "~/features/rain/schemas";
import {
  hourAt,
  hourRange,
  hourTicks,
  levelShape,
  PLOT,
  rainBars,
  rainMax,
  valueText,
  xOf,
} from "./chart";

type Values = (number | null)[];
const START = Date.parse("2026-12-22T21:00:00.000Z");
/** 24 points; hours not given are 0. */
const history = (
  kind: HistoryResponse["kind"],
  values: Values,
): HistoryResponse => ({
  id: "1",
  kind,
  points: Array.from({ length: 24 }, (_, i) => ({
    at: new Date(START + i * 3600_000).toISOString(),
    value: i in values ? (values[i] ?? null) : 0,
  })),
});
const points = (kind: HistoryResponse["kind"], values: Values) =>
  history(kind, values).points;
const nulls = (over: Record<number, number>): Values =>
  Array.from({ length: 24 }, (_, i) => over[i] ?? null);

describe("hours", () => {
  it("are São Paulo's", () => {
    expect(hourRange("2026-12-22T21:00:00.000Z")).toBe("18h às 19h");
    expect(hourRange("2026-12-23T02:00:00.000Z")).toBe("23h às 0h");
  });

  it("label every sixth hour of the clock", () => {
    expect(hourTicks(points("rain", [])).map((t) => t.label)).toEqual([
      "18h",
      "0h",
      "6h",
      "12h",
    ]);
  });

  it("are found from a horizontal position", () => {
    for (const kind of ["rain", "level"] as const)
      for (const i of [0, 11, 23]) expect(hourAt(kind, xOf(kind, i))).toBe(i);
    expect(hourAt("rain", -50)).toBe(0);
    expect(hourAt("rain", 9999)).toBe(23);
  });
});

describe("rain bars", () => {
  it("scale to a round maximum, never below 2 mm", () => {
    expect(rainMax(points("rain", []))).toBe(2);
    expect(rainMax(points("rain", nulls({})))).toBe(2);
    expect(rainMax(points("rain", [2.1]))).toBe(5);
    expect(rainMax(points("rain", [37.3]))).toBe(50);
    expect(rainMax(points("rain", [200]))).toBe(200);
  });

  it("exist only for hours with rain, and are visible however small", () => {
    const bars = rainBars(points("rain", [0, null, 0.1, 100]));
    expect(bars.map((b) => b.index)).toEqual([2, 3]);
    expect(bars[0]?.height).toBeGreaterThanOrEqual(2);
    expect(bars[1]?.height).toBe(PLOT.bottom - PLOT.top);
  });
});

describe("level line", () => {
  it("breaks at gaps and marks a lone hour with a dot", () => {
    const shape = levelShape(
      points("level", nulls({ 0: 0, 1: 40, 3: 20, 6: 0, 7: 40 })),
    );
    expect(shape.lines).toHaveLength(2);
    expect(shape.lone.map((p) => p.index)).toEqual([3]);
    expect(shape.last?.index).toBe(7);
    expect(shape.ys[2]).toBeNull();
    // Higher water is higher on the screen.
    expect(shape.ys[1]).toBe(PLOT.top);
    expect(shape.ys[0]).toBe(PLOT.bottom);
  });

  it("does not blow up a change of a few centimetres", () => {
    const { ys } = levelShape(points("level", [0, 1, 0]));
    expect(Math.abs((ys[0] ?? 0) - (ys[1] ?? 0))).toBeLessThan(
      (PLOT.bottom - PLOT.top) / 10,
    );
  });

  it("has nothing to draw without data", () => {
    expect(levelShape(points("level", nulls({})))).toMatchObject({
      lines: [],
      lone: [],
      last: null,
    });
  });
});

describe("valueText", () => {
  it("tells rain, dry and missing apart", () => {
    const h = history("rain", [37.3, 0, null]);
    expect(valueText(h, 0)).toBe("37,3 mm");
    expect(valueText(h, 1)).toBe("Sem chuva");
    expect(valueText(h, 2)).toBe("Sem dados");
  });

  it("marks the current rain hour as incomplete", () => {
    const last = (value: number | null) =>
      valueText(history("rain", [...Array(23).fill(0), value]), 23);
    expect(last(1.3)).toBe("1,3 mm até agora");
    expect(last(0)).toBe("Sem chuva até agora");
    expect(last(null)).toBe("Sem dados até agora");
  });

  it("compares a level with the first reading, without numbers", () => {
    const h = history("level", [null, 0, 12, -3, 0, null]);
    expect([0, 1, 2, 3, 4, 5].map((i) => valueText(h, i))).toEqual([
      "Sem dados",
      "Primeira leitura",
      "Mais alto que na primeira leitura",
      "Mais baixo que na primeira leitura",
      "Igual à primeira leitura",
      "Sem dados",
    ]);
  });
});
