/**
 * Builds public/flood-areas/ from GeoSampa's estimated 100-year flood areas:
 * `bun scripts/build-flood-areas.ts`. Pages stay in .cache/flood-areas/, so a
 * stopped run continues where it was.
 */
import { mkdir, rename } from "node:fs/promises";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import {
  AREA_COLOR,
  FLOOD_AREAS,
  OVERVIEW_SCALE,
  TILE_HEIGHT,
  TILE_WIDTH,
  toPixel,
} from "../src/features/floods/areas.ts";

const SOURCE =
  "http://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs" +
  "?service=WFS&version=2.0.0&request=GetFeature" +
  "&outputFormat=application/json&srsName=EPSG:4326" +
  "&typeNames=geoportal:mancha_inundacao_100&sortBy=cd_identificador" +
  "&propertyName=cd_identificador,nm_bacia_hidrografica,ge_poligono";
const SHAPES = 646_740;
const PAGE = 30_000;
const CACHE = ".cache/flood-areas";
const WAITS_S = [30, 60, 120];

type Point = [number, number];
type Page = {
  numberMatched: number;
  features: {
    geometry:
      | { type: "Polygon"; coordinates: Point[][] }
      | { type: "MultiPolygon"; coordinates: Point[][][] };
    properties: { cd_identificador: number; nm_bacia_hidrografica: string };
  }[];
};

/**
 * Paints every pixel a polygon touches, however small the polygon is: the
 * pixels its edges cross, then those whose centre is inside. Rings are in
 * pixels, holes included.
 */
export function paint(
  pixels: Uint8Array,
  width: number,
  height: number,
  rings: Point[][],
) {
  const set = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < width && y < height) pixels[y * width + x] = 1;
  };
  let top = Infinity;
  let bottom = -Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x0, y0] = ring[i - 1]!;
      const [x1, y1] = ring[i]!;
      top = Math.min(top, y0, y1);
      bottom = Math.max(bottom, y0, y1);
      // Walk the cells along the edge, crossing one border at a time.
      let x = Math.floor(x0);
      let y = Math.floor(y0);
      let across = Math.abs(Math.floor(x1) - x);
      let down = Math.abs(Math.floor(y1) - y);
      const stepX = Math.sign(x1 - x0);
      const stepY = Math.sign(y1 - y0);
      // How far along the edge, from 0 to 1, the next border of each kind is.
      const deltaX = Math.abs(1 / (x1 - x0));
      const deltaY = Math.abs(1 / (y1 - y0));
      let nextX = (stepX > 0 ? x + 1 - x0 : x0 - x) * deltaX;
      let nextY = (stepY > 0 ? y + 1 - y0 : y0 - y) * deltaY;
      set(x, y);
      while (across || down) {
        if (across && (!down || nextX < nextY)) {
          x += stepX;
          nextX += deltaX;
          across--;
        } else {
          y += stepY;
          nextY += deltaY;
          down--;
        }
        set(x, y);
      }
    }
  }
  for (let row = Math.ceil(top - 0.5); row + 0.5 < bottom; row++) {
    const at = row + 0.5;
    const crossings: number[] = [];
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [x0, y0] = ring[i - 1]!;
        const [x1, y1] = ring[i]!;
        if (y0 <= at !== y1 <= at)
          crossings.push(x0 + ((at - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const end = crossings[i]! - 0.5;
      for (let x = Math.ceil(crossings[i - 1]! - 0.5); x <= end; x++)
        set(x, row);
    }
  }
}

/** One pixel per block of `by`, painted if any in it is: rivers stay whole. */
export function shrink(
  pixels: Uint8Array,
  width: number,
  height: number,
  by: number,
) {
  const across = width / by;
  const small = new Uint8Array(across * (height / by));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (pixels[y * width + x])
        small[Math.floor(y / by) * across + Math.floor(x / by)] = 1;
  return small;
}

function chunk(type: string, data: Buffer) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** A one-bit palette PNG: 0 is transparent, 1 is the flood colour. */
export function encodePng(pixels: Uint8Array, width: number, height: number) {
  const stride = Math.ceil(width / 8) + 1; // Each row starts with a filter byte.
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[y * width + x])
        rows[y * stride + 1 + (x >> 3)]! |= 128 >> (x & 7);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([1, 3, 0, 0, 0], 8); // One bit, palette.
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from([0, 0, 0, ...AREA_COLOR])),
    chunk("tRNS", Buffer.from([0])),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Throws unless the text is the whole of the page that starts at `start`. */
function readPage(text: string, start: number): Page {
  const page = JSON.parse(text) as Page;
  const expected = Math.min(PAGE, SHAPES - start);
  if (page.numberMatched !== SHAPES)
    throw new Error(`source has ${page.numberMatched} shapes, not ${SHAPES}`);
  if (page.features.length !== expected)
    throw new Error(`${page.features.length} shapes, not ${expected}`);
  return page;
}

async function loadPage(start: number): Promise<Page> {
  const path = `${CACHE}/page-${String(start / PAGE).padStart(2, "0")}.json`;
  const cached = Bun.file(path);
  if (await cached.exists()) return readPage(await cached.text(), start);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(
        `${SOURCE}&count=${PAGE}&startIndex=${start}`,
        {
          headers: { "User-Agent": "data-download/1.0" },
          signal: AbortSignal.timeout(300_000),
        },
      );
      if (!response.ok) throw new Error(`status ${response.status}`);
      const text = await response.text();
      const page = readPage(text, start);
      await Bun.write(`${path}.part`, text);
      await rename(`${path}.part`, path);
      console.log(`saved ${path} (${(text.length / 1e6).toFixed(1)} MB)`);
      return page;
    } catch (error) {
      const wait = WAITS_S[attempt];
      if (wait === undefined) throw error;
      console.log(`page at ${start} failed: ${error}; waiting ${wait} s`);
      await Bun.sleep(wait * 1000);
    }
  }
}

/** Reads a written image back, at the spot the map would show a point. */
async function isPainted([lng, lat]: Point) {
  const [px, py] = toPixel(lng, lat);
  for (const { url, coordinates } of FLOOD_AREAS) {
    const [left, top] = toPixel(...coordinates[0]);
    const x = Math.floor(px - left);
    const y = Math.floor(py - top);
    if (x < 0 || y < 0 || x >= TILE_WIDTH || y >= TILE_HEIGHT) continue;
    const png = Buffer.from(await Bun.file(`public${url}`).arrayBuffer());
    let at = 8;
    while (png.toString("latin1", at + 4, at + 8) !== "IDAT")
      at += png.readUInt32BE(at) + 12;
    const rows = inflateSync(
      png.subarray(at + 8, at + 8 + png.readUInt32BE(at)),
    );
    const byte = rows[y * (Math.ceil(TILE_WIDTH / 8) + 1) + 1 + (x >> 3)]!;
    return (byte & (128 >> (x & 7))) !== 0;
  }
  return false;
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir("public/flood-areas", { recursive: true });
  const width = TILE_WIDTH * 2;
  const height = TILE_HEIGHT * 2;
  const pixels = new Uint8Array(width * height);
  const ids = new Set<number>();
  const basins = new Map<string, number>();
  const picks = new Set<number>();
  while (picks.size < 10) picks.add(Math.floor(Math.random() * SHAPES));
  const samples: { id: number; point: Point }[] = [];
  let outside = 0;
  let seen = 0;

  for (let start = 0; start < SHAPES; start += PAGE) {
    for (const { geometry, properties } of (await loadPage(start)).features) {
      const id = properties.cd_identificador;
      const basin = properties.nm_bacia_hidrografica;
      ids.add(id);
      basins.set(basin, (basins.get(basin) ?? 0) + 1);
      const polygons =
        geometry.type === "Polygon"
          ? [geometry.coordinates]
          : geometry.coordinates;
      if (picks.has(seen++)) samples.push({ id, point: polygons[0]![0]![0]! });
      for (const polygon of polygons) {
        const rings = polygon.map((ring) =>
          ring.map(([lng, lat]) => {
            const [x, y] = toPixel(lng, lat);
            if (x < 0 || y < 0 || x >= width || y >= height) outside++;
            return [x, y] as Point;
          }),
        );
        paint(pixels, width, height, rings);
      }
    }
  }
  if (ids.size !== SHAPES)
    throw new Error(`${ids.size} distinct shapes, not ${SHAPES}`);
  if (outside) throw new Error(`${outside} points fall outside the images`);

  let bytes = 0;
  for (const { url, overviewUrl, coordinates } of FLOOD_AREAS) {
    const [left, top] = toPixel(...coordinates[0]).map(Math.round) as Point;
    const tile = new Uint8Array(TILE_WIDTH * TILE_HEIGHT);
    for (let y = 0; y < TILE_HEIGHT; y++) {
      const from = (top + y) * width + left;
      tile.set(pixels.subarray(from, from + TILE_WIDTH), y * TILE_WIDTH);
    }
    const overview = encodePng(
      shrink(tile, TILE_WIDTH, TILE_HEIGHT, OVERVIEW_SCALE),
      TILE_WIDTH / OVERVIEW_SCALE,
      TILE_HEIGHT / OVERVIEW_SCALE,
    );
    for (const [path, png] of [
      [url, encodePng(tile, TILE_WIDTH, TILE_HEIGHT)],
      [overviewUrl, overview],
    ] as const) {
      await Bun.write(`public${path}`, png);
      bytes += png.length;
      console.log(`public${path}: ${png.length} bytes`);
    }
  }
  console.log(`total: ${bytes} bytes, ${basins.size} basins`);
  for (const [name, count] of [...basins].sort())
    console.log(`  ${name}: ${count}`);
  for (const { id, point } of samples) {
    const ok = await isPainted(point);
    console.log(`shape ${id} at ${point}: ${ok ? "painted" : "MISSING"}`);
    if (!ok) process.exitCode = 1;
  }
}

if (import.meta.main) await main();
