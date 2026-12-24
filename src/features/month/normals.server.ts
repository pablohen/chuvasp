import { GRID, SEA } from "./normals-grid";
import normals from "./normals.generated.js";

/** (max − min) / mean of the year's rain around, above which a cell is rough. */
const ROUGH_OVER = 0.22;
/** How far the cells compared with a cell are from it. */
const AROUND = 2;

type Grid = typeof GRID & {
  /** The 12 months one after the other, each in rows from north to south. */
  values: Int16Array;
};

type Point = { lat: number; lon: number };

export function usualIn(
  { west, north, cell, cols, rows, values }: Grid,
  { lat, lon }: Point,
  month: number,
): { mm: number; rough: boolean } | null {
  const row = Math.floor((north - lat) / cell);
  const col = Math.floor((lon - west) / cell);
  if (row < 0 || row >= rows || col < 0 || col >= cols) return null;

  const isLand = (r: number, c: number) =>
    r >= 0 && r < rows && c >= 0 && c < cols && values[r * cols + c] !== SEA;
  /** The land cells at most `reach` cells from this one, itself included. */
  const landAround = (r: number, c: number, reach: number) => {
    const found: [number, number][] = [];
    for (let i = r - reach; i <= r + reach; i++) {
      for (let j = c - reach; j <= c + reach; j++) {
        if (isLand(i, j)) found.push([i, j]);
      }
    }
    return found;
  };
  // A degree of longitude is shorter than one of latitude.
  const narrowing = Math.cos((lat * Math.PI) / 180);
  const distance = ([r, c]: [number, number]) =>
    Math.hypot(
      north - (r + 0.5) * cell - lat,
      (west + (c + 0.5) * cell - lon) * narrowing,
    );

  // A point by the shore can fall in a cell that is mostly sea.
  const used: [number, number] | undefined = isLand(row, col)
    ? [row, col]
    : landAround(row, col, 1).sort((a, b) => distance(a) - distance(b))[0];
  if (!used) return null;

  const at = (m: number, r: number, c: number) =>
    values[m * rows * cols + r * cols + c]!;
  const totals = landAround(...used, AROUND).map(([r, c]) => {
    let total = 0;
    for (let m = 0; m < 12; m++) total += at(m, r, c);
    return total;
  });
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  const spread = Math.max(...totals) - Math.min(...totals);

  return {
    mm: at(month - 1, ...used),
    rough: spread / mean > ROUGH_OVER,
  };
}

let stored: Grid | undefined;

/** The file is decoded once, when first needed. */
function load(): Grid {
  // A copy, because a Buffer may start at an odd byte.
  const bytes = new Uint8Array(Buffer.from(normals, "base64"));
  const values = new Int16Array(bytes.buffer);
  if (values.length !== 12 * GRID.cols * GRID.rows) {
    throw new Error(`the usual rain has ${values.length} values`);
  }
  return { ...GRID, values };
}

/**
 * The rain that usually falls in a month (1–12) where this point is, in mm,
 * from CHIRPS v3 (1991–2020). `rough` says it changes a lot nearby, as on the
 * coast and in the hills, so no one should be judged against it. `null` is at
 * sea or outside the state's window.
 */
export function usualAt(
  at: Point,
  month: number,
): { mm: number; rough: boolean } | null {
  if (!Number.isInteger(month) || month < 1 || month > 12)
    throw new RangeError(`no month ${month}`);
  stored ??= load();
  return usualIn(stored, at, month);
}
