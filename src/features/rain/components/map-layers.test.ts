import { describe, expect, it } from "bun:test";
import { FLOOD_ICONS, FLOOD_LINES } from "~/features/floods/icons";
import { pickHit, type TapMap } from "./map-layers";

type Mark = {
  layer: string;
  id: string;
  /** Pixels; a mark is a square of side 2r, and lines are wide marks. */
  x: number;
  y: number;
  r: number;
  order?: number;
};

/** Coordinates are pixels, and hits come lowest first, the worst case. */
function fakeMap(marks: Mark[], missing: string[] = []): TapMap {
  return {
    getZoom: () => 13,
    getLayer: (id) => (missing.includes(id) ? undefined : { id }),
    project: ([x, y]) => ({ x, y }),
    queryRenderedFeatures: (box, { layers }) => {
      if (layers.some((id) => missing.includes(id)))
        throw new Error("no such layer");
      const [from, to] = box;
      const [x0, y0] =
        typeof from === "number" ? (box as [number, number]) : from;
      const [x1, y1] = typeof to === "number" ? (box as [number, number]) : to;
      return marks
        .filter(
          (m) =>
            layers.includes(m.layer) &&
            m.x + m.r >= x0 &&
            m.x - m.r <= x1 &&
            m.y + m.r >= y0 &&
            m.y - m.r <= y1,
        )
        .map((m) => ({
          layer: { id: m.layer },
          geometry: { type: "Point", coordinates: [m.x, m.y] },
          properties: { id: m.id, order: m.order },
        }));
    },
  };
}
const square = (id: string, order: number, x = 100): Mark => ({
  layer: "floods",
  id,
  order,
  x,
  y: 100,
  r: 10,
});
const dot = (id: string, x = 100): Mark => ({
  layer: "stations",
  id,
  x,
  y: 100,
  r: 4,
});
const hitLine = (id: string, x: number, order = 0): Mark => ({
  layer: "floods-hit",
  id,
  order,
  x,
  y: 100,
  r: 14,
});
const tap = { x: 100, y: 100 };

describe("pickHit", () => {
  it("takes the most urgent of the floods stacked on a corner", () => {
    const marks = [square("ended", 1), square("active", 6), square("old", 2)];
    expect(pickHit(fakeMap(marks), tap)).toEqual({
      kind: "flood",
      id: "active",
    });
  });

  it("takes a flood over the station below it", () => {
    const marks = [dot("920"), square("flood", 0)];
    expect(pickHit(fakeMap(marks), tap)).toEqual({
      kind: "flood",
      id: "flood",
    });
  });

  it("takes the station under the pointer over a line beside it", () => {
    const marks = [dot("920"), hitLine("street", 108)];
    expect(pickHit(fakeMap(marks), tap)).toEqual({
      kind: "station",
      id: "920",
    });
  });

  it("takes a line in reach over a station that was missed", () => {
    const marks = [dot("920", 110), hitLine("a", 108), hitLine("b", 108, 6)];
    expect(pickHit(fakeMap(marks), tap)).toEqual({ kind: "flood", id: "b" });
  });

  it("takes the closest station in reach, or nothing", () => {
    expect(pickHit(fakeMap([dot("far", 112), dot("near", 92)]), tap)).toEqual({
      kind: "station",
      id: "near",
    });
    expect(pickHit(fakeMap([dot("far", 200)]), tap)).toBeUndefined();
  });

  it("works on a map with floods only", () => {
    const map = fakeMap([square("flood", 0, 118)], ["stations", "levels"]);
    expect(pickHit(map, tap)).toEqual({ kind: "flood", id: "flood" });
  });
});

describe("FLOOD_LINES", () => {
  it("tells every state apart by form, always broken", () => {
    const forms = FLOOD_ICONS.map((icon) => FLOOD_LINES[icon].dash.join());
    expect(new Set(forms).size).toBe(FLOOD_ICONS.length);
    for (const icon of FLOOD_ICONS)
      expect(FLOOD_LINES[icon].dash.length).toBeGreaterThanOrEqual(2);
  });
});
