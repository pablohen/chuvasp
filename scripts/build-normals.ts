/**
 * Builds the usual rain for each month, `bun scripts/build-normals.ts`:
 * src/features/month/normals.generated.js, the state's mean of 1991–2020 in
 * cells of 0.05°. From CHIRPS v3, Climate Hazards Center, UC Santa Barbara
 * (CC BY 4.0), averaged here and divided by its gauge-undercatch factors.
 *
 * It asks for about 1,100 pieces of files, one at a time, so it takes about
 * 25 minutes. Each file's window stays in .cache/normals/: run it again to go
 * on after a failure, or delete that folder to get newer data.
 *
 * With a month, `bun scripts/build-normals.ts 1`, it only reads that month's
 * files and writes nothing, to try it first.
 */
import { rename } from "node:fs/promises";
import { GRID, SEA } from "../src/features/month/normals-grid.ts";

const BASE = "https://data.chc.ucsb.edu/products/CHIRPS/v3.0";
const CACHE = `${import.meta.dir}/../.cache/normals`;
const FILE = `${import.meta.dir}/../src/features/month/normals.generated.js`;
const FIRST_YEAR = 1991;
const YEARS = 30;
const PAUSE_MS = 250;
const TRIES = 7;
/** More than the directory of either kind of file and the lists after it. */
const DIRECTORY_BYTES = 40_000;
/** What CHIRPS writes over the sea. */
const NO_DATA = -9999;
/** No month anywhere near the state has this much, in mm. */
const MOST_MM = 3_000;
const CELLS = GRID.cols * GRID.rows;

type Layout = {
  width: number;
  height: number;
  /** Degrees. */
  cell: number;
  west: number;
  north: number;
  /** 1 is none, 5 is LZW. */
  compression: 1 | 5;
  rowsPerStrip: number;
};

const MONTHLY: Layout = {
  width: 1720,
  height: 1900,
  cell: 0.05,
  west: -120,
  north: 35,
  compression: 5,
  rowsPerStrip: 1,
};

const FACTORS: Layout = {
  width: 720,
  height: 360,
  cell: 0.5,
  west: -180,
  north: 90,
  compression: 1,
  rowsPerStrip: 2,
};

/** Bytes `from` to `to`, fewer only where the file ends before `to`. */
async function range(url: string, from: number, to: number) {
  for (let attempt = 1; ; attempt++) {
    await Bun.sleep(PAUSE_MS);
    let failure: string;
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "data-download/1.0",
          Range: `bytes=${from}-${to}`,
        },
        signal: AbortSignal.timeout(60_000),
      });
      const size = Number(
        response.headers.get("content-range")?.split("/")[1] ?? NaN,
      );
      if (response.status === 206 && size > from) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length === Math.min(to + 1, size) - from) return bytes;
        failure = `${bytes.length} bytes`;
      } else {
        await response.body?.cancel();
        failure = `status ${response.status}`;
        // Only a busy or broken server is worth asking again.
        if (response.status !== 429 && response.status < 500) attempt = TRIES;
      }
    } catch (err) {
      failure = String(err);
    }
    if (attempt >= TRIES) throw new Error(`${url}: ${failure}`);
    const wait = 5_000 * 2 ** (attempt - 1);
    console.warn(`${failure}, again in ${wait / 1000} s`);
    await Bun.sleep(wait);
  }
}

/** TIFF's LZW, which widens its codes one code early. */
function unLzw(data: Uint8Array, length: number): Uint8Array {
  const CLEAR = 256;
  const END = 257;
  const out = new Uint8Array(length);
  const table: Uint8Array[] = Array.from({ length: 256 }, (_, byte) =>
    Uint8Array.of(byte),
  );
  table.push(new Uint8Array(), new Uint8Array());
  let written = 0;
  let next = 0;
  let buffer = 0;
  let bits = 0;
  let width = 9;
  let previous: Uint8Array | undefined;
  const extend = (word: Uint8Array, byte: number) => {
    const longer = new Uint8Array(word.length + 1);
    longer.set(word);
    longer[word.length] = byte;
    return longer;
  };
  while (written < length) {
    while (bits < width) {
      if (next >= data.length) throw new Error("LZW data ends early");
      buffer = (buffer << 8) | data[next++]!;
      bits += 8;
    }
    bits -= width;
    const code = buffer >>> bits;
    buffer &= (1 << bits) - 1;
    if (code === END) break;
    if (code === CLEAR) {
      table.length = END + 1;
      width = 9;
      previous = undefined;
      continue;
    }
    let word = table[code];
    if (!word && previous && code === table.length) {
      word = extend(previous, previous[0]!);
    }
    if (!word || written + word.length > length) throw new Error("bad LZW");
    out.set(word, written);
    written += word.length;
    if (previous) {
      table.push(extend(previous, word[0]!));
      if (table.length >= (1 << width) - 1 && width < 12) width++;
    }
    previous = word;
  }
  if (written !== length) throw new Error(`LZW gave ${written} bytes`);
  return out;
}

/**
 * Reads the values of the given rows and columns of a GeoTIFF with three
 * requests. Any layout other than the expected one is a failure.
 */
async function readWindow(
  url: string,
  layout: Layout,
  rows: number[],
  cols: number[],
): Promise<Float32Array> {
  const header = await range(url, 0, 7);
  const head = new DataView(header.buffer);
  if (head.getUint16(0, true) !== 0x4949 || head.getUint16(2, true) !== 42) {
    throw new Error(`${url}: not a little-endian TIFF`);
  }
  const start = head.getUint32(4, true);
  const bytes = await range(url, start, start + DIRECTORY_BYTES - 1);
  const view = new DataView(bytes.buffer);

  // Bytes per value of the TIFF types these files use: short, long, double.
  const sizes: Record<number, number> = { 3: 2, 4: 4, 12: 8 };
  const tags = new Map<number, { type: number; count: number; at: number }>();
  for (let i = 0; i < view.getUint16(0, true); i++) {
    const entry = 2 + 12 * i;
    const type = view.getUint16(entry + 2, true);
    const count = view.getUint32(entry + 4, true);
    const inline = (sizes[type] ?? Infinity) * count <= 4;
    const at = inline ? entry + 8 : view.getUint32(entry + 8, true) - start;
    tags.set(view.getUint16(entry, true), { type, count, at });
  }
  const value = (tag: number, index = 0): number => {
    const found = tags.get(tag);
    const size = found && sizes[found.type];
    if (!found || !size || index >= found.count || found.at < 0) {
      throw new Error(`${url}: no tag ${tag}`);
    }
    const at = found.at + size * index;
    if (found.type === 3) return view.getUint16(at, true);
    if (found.type === 4) return view.getUint32(at, true);
    return view.getFloat64(at, true);
  };

  const { width, height, cell, west, north, compression, rowsPerStrip } =
    layout;
  const strips = Math.ceil(height / rowsPerStrip);
  const expected: [name: string, found: number, wanted: number][] = [
    ["width", value(256), width],
    ["height", value(257), height],
    ["bits", value(258), 32],
    ["compression", value(259), compression],
    ["samples", value(277), 1],
    ["rows per strip", value(278), rowsPerStrip],
    ["predictor", tags.has(317) ? value(317) : 1, 1],
    ["format", value(339), 3],
    ["cell width", value(33550, 0), cell],
    ["cell height", value(33550, 1), cell],
    ["west", value(33922, 3), west],
    ["north", value(33922, 4), north],
    ["strips", tags.get(273)?.count ?? 0, strips],
  ];
  for (const [name, found, wanted] of expected) {
    if (Math.abs(found - wanted) > 1e-9) {
      throw new Error(`${url}: ${name} is ${found}, not ${wanted}`);
    }
  }

  const first = Math.floor(rows[0]! / rowsPerStrip);
  const last = Math.floor(rows.at(-1)! / rowsPerStrip);
  const from = value(273, first);
  const to = value(273, last) + value(279, last) - 1;
  const data = await range(url, from, to);
  if (data.length !== to - from + 1) throw new Error(`${url}: cut short`);

  const decoded = new Map<number, DataView>();
  const rowAt = (row: number) => {
    const strip = Math.floor(row / rowsPerStrip);
    let values = decoded.get(strip);
    if (!values) {
      const at = value(273, strip) - from;
      const raw = data.subarray(at, at + value(279, strip));
      const size =
        4 * width * Math.min(rowsPerStrip, height - strip * rowsPerStrip);
      const whole = compression === 5 ? unLzw(raw, size) : raw.slice();
      if (whole.length !== size) throw new Error(`${url}: strip ${strip}`);
      values = new DataView(whole.buffer, whole.byteOffset, whole.length);
      decoded.set(strip, values);
    }
    return { values, offset: 4 * width * (row % rowsPerStrip) };
  };

  const window = new Float32Array(rows.length * cols.length);
  rows.forEach((row, r) => {
    const { values, offset } = rowAt(row);
    cols.forEach((col, c) => {
      window[r * cols.length + c] = values.getFloat32(offset + 4 * col, true);
    });
  });
  return window;
}

/**
 * The layout's rows and columns that hold the centres of our cells: the same
 * cells in a monthly file, and coarser ones, repeated, in a factor's.
 */
function cellsOf({ cell, west, north }: Layout) {
  const rows = Array.from({ length: GRID.rows }, (_, r) =>
    Math.floor((north - (GRID.north - (r + 0.5) * GRID.cell)) / cell),
  );
  const cols = Array.from({ length: GRID.cols }, (_, c) =>
    Math.floor((GRID.west + (c + 0.5) * GRID.cell - west) / cell),
  );
  return { rows, cols };
}

/** A file's window, from the cache once it was read. */
async function cached(name: string, url: string, layout: Layout) {
  const path = `${CACHE}/${name}.f32`;
  const file = Bun.file(path);
  if (await file.exists()) {
    const window = new Float32Array(await file.arrayBuffer());
    if (window.length !== CELLS) throw new Error(`${path}: delete it`);
    return window;
  }
  const { rows, cols } = cellsOf(layout);
  const window = await readWindow(url, layout, rows, cols);
  await Bun.write(`${path}.part`, window);
  await rename(`${path}.part`, path);
  return window;
}

const pad = (month: number) => String(month).padStart(2, "0");

/** A month's mean of the 30 years, divided by its factor. NaN is the sea. */
async function readMonth(month: number, sea: Uint8Array | undefined) {
  const factors = await cached(
    `factor-${pad(month)}`,
    `${BASE}/diagnostics/legates-willmott_corrections/legates_corrfactor_0.5Deg.90N90S.${pad(month)}.tif`,
    FACTORS,
  );
  const sum = new Float64Array(CELLS);
  for (let year = FIRST_YEAR; year < FIRST_YEAR + YEARS; year++) {
    const name = `${year}.${pad(month)}`;
    const window = await cached(
      name,
      `${BASE}/monthly/latam/tifs/chirps-v3.0.${name}.tif`,
      MONTHLY,
    );
    const empty = Uint8Array.from(window, (mm) => Number(mm === NO_DATA));
    sea ??= empty;
    window.forEach((mm, i) => {
      if (empty[i] !== sea![i]) {
        throw new Error(`${name}: cell ${i} has data in some files only`);
      }
      if (!empty[i] && !(mm >= 0 && mm < MOST_MM)) {
        throw new Error(`${name}: cell ${i} has ${mm} mm`);
      }
      sum[i]! += mm;
    });
    console.log(name);
  }
  const mean = sum.map((total, i) => {
    if (sea![i]) return NaN;
    const factor = factors[i]!;
    if (!(factor > 0.5 && factor < 3)) {
      throw new Error(`month ${month}: cell ${i} has a factor of ${factor}`);
    }
    return total / YEARS / factor;
  });
  return { mean, sea: sea! };
}

const only = process.argv[2] ? Number(process.argv[2]) : undefined;
if (only !== undefined) {
  const { mean } = await readMonth(only, undefined);
  const land = mean.filter((mm) => !Number.isNaN(mm));
  const average = land.reduce((a, b) => a + b, 0) / land.length;
  console.log(`${land.length} land cells, ${average.toFixed(1)} mm`);
} else {
  const values = new Int16Array(12 * CELLS);
  let sea: Uint8Array | undefined;
  for (let month = 1; month <= 12; month++) {
    const read = await readMonth(month, sea);
    sea = read.sea;
    read.mean.forEach((mm, i) => {
      values[(month - 1) * CELLS + i] = Number.isNaN(mm) ? SEA : Math.round(mm);
    });
  }
  await Bun.write(
    FILE,
    "// CHIRPS v3, Climate Hazards Center, UC Santa Barbara (CC BY 4.0), averaged\n" +
      "// for 1991–2020 and adjusted. Built by scripts/build-normals.ts.\n" +
      `export default "${Buffer.from(values.buffer).toString("base64")}";\n`,
  );
  console.log(`${values.length} values, ${sea!.filter((s) => !s).length} land`);
}
