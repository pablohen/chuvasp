import { describe, expect, it } from "bun:test";
import { GRID, SEA } from "./normals-grid";
import { usualAt, usualIn } from "./normals.server";

/**
 * A grid of one-degree cells with its corner at 0° E, 0° N, each row written
 * as the January rain of its cells. The other months are zero, except July,
 * which gets a millimetre.
 */
function gridOf(january: number[][]) {
  const rows = january.length;
  const cols = january[0]!.length;
  const values = new Int16Array(12 * rows * cols);
  january.flat().forEach((mm, i) => {
    for (let month = 0; month < 12; month++) {
      values[month * rows * cols + i] =
        mm === SEA ? SEA : month === 0 ? mm : month === 6 ? 1 : 0;
    }
  });
  return { west: 0, north: 0, cell: 1, cols, rows, values };
}

/** The middle of a cell of such a grid. */
const middle = (row: number, col: number) => ({
  lat: -(row + 0.5),
  lon: col + 0.5,
});

describe("usualIn", () => {
  const grid = gridOf([
    [100, 110, SEA, SEA, SEA],
    [120, 130, SEA, SEA, SEA],
    [140, 150, 160, SEA, SEA],
  ]);

  it("gives the month of the cell that holds the point", () => {
    expect(usualIn(grid, middle(1, 1), 1)?.mm).toBe(130);
    expect(usualIn(grid, { lat: -1.99, lon: 0.01 }, 1)?.mm).toBe(120);
    expect(usualIn(grid, middle(1, 1), 7)?.mm).toBe(1);
    expect(usualIn(grid, middle(1, 1), 12)?.mm).toBe(0);
  });

  it("uses the nearest of the 8 neighbours for a sea cell", () => {
    expect(usualIn(grid, middle(0, 2), 1)?.mm).toBe(110);
    // Near the bottom of its cell, the one below is nearer.
    expect(usualIn(grid, { lat: -1.9, lon: 2.5 }, 1)?.mm).toBe(160);
    expect(usualIn(grid, { lat: -1.5, lon: 2.1 }, 1)?.mm).toBe(130);
  });

  it("knows nothing far at sea or outside the grid", () => {
    expect(usualIn(grid, middle(0, 4), 1)).toBeNull();
    expect(usualIn(grid, { lat: 0.5, lon: 0.5 }, 1)).toBeNull();
    expect(usualIn(grid, { lat: -3.5, lon: 0.5 }, 1)).toBeNull();
    expect(usualIn(grid, { lat: -0.5, lon: -0.5 }, 1)).toBeNull();
    expect(usualIn(grid, { lat: -0.5, lon: 5.5 }, 1)).toBeNull();
  });

  /** A 7 × 7 grid of 100 mm with one other cell. The yearly total adds 1. */
  const flatBut = (row: number, col: number, mm: number) => {
    const rows = Array.from({ length: 7 }, () => Array<number>(7).fill(100));
    rows[row]![col] = mm;
    return gridOf(rows);
  };
  const roughAt = (grid: ReturnType<typeof gridOf>) =>
    usualIn(grid, middle(3, 3), 1)?.rough;

  it("is rough when the year's rain varies by more than 0.22 around", () => {
    // (max − min) / mean of the totals: 23 over 101.92, then 22 over 101.88.
    expect(roughAt(flatBut(1, 1, 123))).toBe(true);
    expect(roughAt(flatBut(5, 5, 122))).toBe(false);
  });

  it("looks only at the 5 × 5 cells around", () => {
    expect(roughAt(flatBut(0, 3, 900))).toBe(false);
    expect(roughAt(flatBut(3, 6, 900))).toBe(false);
  });

  it("leaves the sea out of the comparison", () => {
    expect(roughAt(flatBut(3, 4, SEA))).toBe(false);
  });
});

describe("usualAt", () => {
  const total = (at: { lat: number; lon: number }) =>
    Array.from({ length: 12 }, (_, i) => usualAt(at, i + 1)!.mm).reduce(
      (a, b) => a + b,
    );

  // INMET's stations, with its normals of 1991–2020 for the year, in mm.
  const STATIONS = [
    ["Franca", -20.58, -47.37, 1650.7],
    ["São Carlos", -21.98, -47.88, 1492.3],
    ["Mirante de Santana", -23.5, -46.62, 1658.3],
    ["Catanduva", -21.12, -48.93, 1211.6],
    ["São Simão", -21.48, -47.55, 1374.7],
    ["Votuporanga", -20.42, -49.98, 1317.1],
  ] as const;

  it.each(STATIONS)("is near INMET's year at %s", (_, lat, lon, normal) => {
    const at = { lat, lon };
    expect(Math.abs(total(at) - normal) / normal).toBeLessThanOrEqual(0.15);
    expect(usualAt(at, 1)!.mm).toBeGreaterThan(usualAt(at, 7)!.mm);
  });

  it.each([
    ["Bertioga", -23.85, -46.14],
    ["Santos", -23.96, -46.33],
    ["Ubatuba", -23.43, -45.07],
    ["Caraguatatuba", -23.62, -45.41],
    ["Campos do Jordão", -22.74, -45.59],
  ])("is rough in %s", (_, lat, lon) => {
    expect(usualAt({ lat, lon }, 1)!.rough).toBe(true);
  });

  it.each([
    ["Campinas", -22.91, -47.06],
    ["Franca", -20.54, -47.4],
    ["Votuporanga", -20.42, -49.97],
    ["São Carlos", -22.02, -47.89],
    ["Mirante de Santana", -23.5, -46.62],
  ])("is not rough in %s", (_, lat, lon) => {
    expect(usualAt({ lat, lon }, 1)!.rough).toBe(false);
  });

  it("refuses a month that doesn't exist", () => {
    for (const month of [0, 13, 1.5, Number.NaN])
      expect(() => usualAt({ lat: -22.9, lon: -47.06 }, month)).toThrow(
        "month",
      );
  });

  it("covers the grid's corners and knows nothing far at sea", () => {
    expect(
      usualAt({ lat: GRID.north - 0.01, lon: GRID.west + 0.01 }, 1),
    ).not.toBeNull();
    expect(usualAt({ lat: -25.4, lon: -44.1 }, 1)).toBeNull();
  });
});
