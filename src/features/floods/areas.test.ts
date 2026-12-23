import { describe, expect, it } from "bun:test";
import { inflateSync } from "node:zlib";
import { MercatorCoordinate } from "maplibre-gl";
import { encodePng, paint, shrink } from "../../../scripts/build-flood-areas";
import {
  FLOOD_AREAS,
  OVERVIEW_SCALE,
  PAINTED_AREAS,
  TILE_HEIGHT,
  TILE_WIDTH,
  toPixel,
} from "./areas";

/** The pixels of a one-bit palette PNG as this build writes it. */
function decode(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = Math.ceil(width / 8) + 1;
  const at = (x: number, y: number) =>
    (raw[y * stride + 1 + (x >> 3)]! >> (7 - (x & 7))) & 1;
  return { width, height, at };
}

/** Painted pixels of a small grid, as "x,y". */
function painted(rings: [number, number][][], width = 6, height = 6) {
  const pixels = new Uint8Array(width * height);
  paint(pixels, width, height, rings);
  return [...pixels.keys()]
    .filter((i) => pixels[i])
    .map((i) => `${i % width},${Math.floor(i / width)}`);
}

const box = (x0: number, y0: number, x1: number, y1: number) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ] as [number, number][];

describe("paint", () => {
  it("paints the pixel around a shape smaller than it", () => {
    expect(painted([box(2.1, 3.1, 2.4, 3.4)])).toEqual(["2,3"]);
  });

  it("paints every pixel a shape touches", () => {
    expect(painted([box(1.8, 1.8, 2.2, 2.2)])).toEqual([
      "1,1",
      "2,1",
      "1,2",
      "2,2",
    ]);
  });

  it("paints a pixel only a slanted edge crosses", () => {
    const triangle: [number, number][] = [
      [0.5, 0.5],
      [2.5, 1.7],
      [0.5, 1.7],
      [0.5, 0.5],
    ];
    expect(painted([triangle])).toEqual(["0,0", "1,0", "0,1", "1,1", "2,1"]);
  });

  it("fills the inside and leaves a hole", () => {
    const pixels = painted([box(0.5, 0.5, 5.5, 5.5), box(1.9, 1.9, 4.1, 4.1)]);
    expect(pixels).toContain("1,3");
    expect(pixels).not.toContain("2,2");
    expect(pixels).not.toContain("3,3");
    expect(pixels).toHaveLength(32);
  });
});

describe("shrink", () => {
  it("keeps a block with any painted pixel, however few", () => {
    const pixels = new Uint8Array(8 * 4);
    pixels[3 * 8 + 5] = 1;
    expect([...shrink(pixels, 8, 4, 4)]).toEqual([0, 1]);
  });
});

describe("FLOOD_AREAS", () => {
  const [nw, ne, sw, se] = FLOOD_AREAS.map((a) => a.coordinates);

  it("has four images that meet without gap or overlap", () => {
    expect(FLOOD_AREAS).toHaveLength(4);
    // Corners run top left, top right, bottom right, bottom left.
    expect(nw![1]).toEqual(ne![0]);
    expect(nw![2]).toEqual(ne![3]);
    expect(nw![3]).toEqual(sw![0]);
    expect(nw![2]).toEqual(sw![1]);
    expect(ne![2]).toEqual(se![1]);
    expect(sw![2]).toEqual(se![3]);
    expect(nw![2]).toEqual(se![0]);
    expect(Math.max(TILE_WIDTH, TILE_HEIGHT)).toBeLessThanOrEqual(4096);
  });

  it("places rows in Web Mercator, as MapLibre stretches the images", () => {
    const top = MercatorCoordinate.fromLngLat(nw![0]).y;
    const bottom = MercatorCoordinate.fromLngLat(nw![3]).y;
    const middle = (nw![0][1] + nw![3][1]) / 2;
    const lat = MercatorCoordinate.fromLngLat([-46.6, middle]).y;
    const [, row] = toPixel(-46.6, middle);
    expect(row).toBeCloseTo(((lat - top) / (bottom - top)) * TILE_HEIGHT, 6);
    // Spacing rows evenly by latitude would be off by more than a pixel.
    expect(Math.abs(row - TILE_HEIGHT / 2)).toBeGreaterThan(1);
  });

  it("ships small images of the size the corners assume", async () => {
    let bytes = 0;
    for (const { url, overviewUrl } of FLOOD_AREAS)
      for (const [path, scale] of [
        [url, 1],
        [overviewUrl, OVERVIEW_SCALE],
      ] as const) {
        const file = Bun.file(`public${path}`);
        const png = decode(Buffer.from(await file.arrayBuffer()));
        expect([png.width, png.height]).toEqual([
          TILE_WIDTH / scale,
          TILE_HEIGHT / scale,
        ]);
        bytes += file.size;
      }
    expect(bytes).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  });

  it("leaves out only images without any area", async () => {
    for (const area of FLOOD_AREAS) {
      const file = Bun.file(`public${area.overviewUrl}`);
      const png = decode(Buffer.from(await file.arrayBuffer()));
      let painted = false;
      for (let y = 0; y < png.height; y++)
        for (let x = 0; x < png.width; x++) painted ||= png.at(x, y) === 1;
      expect(PAINTED_AREAS.includes(area)).toBe(painted);
    }
  });
});

describe("encodePng", () => {
  it("keeps every pixel, in a width that is not a whole byte", () => {
    const pixels = new Uint8Array(11 * 3);
    pixels[0] = pixels[10] = pixels[11 * 2 + 8] = 1;
    const png = decode(encodePng(pixels, 11, 3));
    expect([png.width, png.height]).toEqual([11, 3]);
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 11; x++)
        expect(png.at(x, y)).toBe(pixels[y * 11 + x]!);
  });
});
