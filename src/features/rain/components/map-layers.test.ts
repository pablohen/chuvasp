import { describe, expect, it } from "bun:test";
import { FLOOD_ICONS, FLOOD_LINES } from "~/features/floods/icons";
import { PAINTED_AREAS } from "~/features/floods/areas";
import type { Warning } from "../schemas";
import {
  type AreaMap,
  areaSource,
  circlePaint,
  controlFloodAreas,
  isAreaSource,
  LEVEL_SIZES,
  levelShift,
  type LiveAreaMap,
  pickHit,
  syncFloodAreas,
  type TapMap,
  toArea,
} from "./map-layers";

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

describe("at the whole state's zoom", () => {
  it("draws smaller marks, and leaves the closer ones as they were", () => {
    const radius = circlePaint("light")!["circle-radius"] as unknown[];
    const [, , , ...stops] = radius;
    const sizes = (match: unknown) => {
      const [, , , silent, , dry, , b1, , b2, , b3, , b4, b5] =
        match as number[];
      return [silent, dry, b1, b2, b3, b4, b5];
    };
    expect([stops[0], sizes(stops[1])]).toEqual([
      5,
      [1.5, 1.5, 3, 3.5, 4.5, 5.5, 6.5],
    ]);
    expect([stops[2], sizes(stops[3])]).toEqual([
      8,
      [2.5, 2.5, 4.5, 5.5, 6.5, 8, 9.5],
    ]);
    expect([stops[4], sizes(stops[5])]).toEqual([
      13,
      [5, 5, 9, 10, 12, 14, 16],
    ]);
  });

  it("keeps the river marks' taps on the marks", () => {
    expect(LEVEL_SIZES[0]).toEqual([5, 0.35]);
    for (const [zoom, size] of LEVEL_SIZES)
      expect(levelShift(zoom)).toBeCloseTo(18 * size);
    expect(levelShift(3)).toBeCloseTo(18 * 0.35);
    expect(levelShift(6.5)).toBeCloseTo((18 * (0.35 + 0.6)) / 2);
    expect(levelShift(15)).toBeCloseTo(18 * 1.1);
  });
});

describe("toArea", () => {
  const warning = {
    severity: 2,
    cities: ["3509502", "3506003"],
  } as Warning;

  it("draws nothing without a warning or before the borders load", () => {
    expect(toArea(warning, null).features).toEqual([]);
    expect(toArea(undefined, {}).features).toEqual([]);
  });

  it("draws each of its cities", () => {
    const ring: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ];
    const shapes = { "3509502": [ring, ring], "3506003": [ring] };
    const { features } = toArea(warning, shapes);
    expect(features.map((f) => f.geometry.coordinates)).toEqual([
      [[ring], [ring]],
      [[ring]],
    ]);
    expect(features[0]?.properties.severity).toBe(2);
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

/** A map that keeps layers in order, over a small basemap. */
function areaMap(basemap: { id: string; type: string; text?: true }[]) {
  const order = [...basemap, { id: "warning-fill", type: "fill" }].map(
    ({ id, type, text }: { id: string; type: string; text?: true }) => ({
      id,
      type,
      layout: text ? { "text-field": "x" } : {},
    }),
  );
  const sources = new Map<string, string>();
  const hidden = new Set<string>();
  const view = { zoom: 10, west: -46.7, east: -46.65, south: -23.6 };
  const map: AreaMap = {
    getZoom: () => view.zoom,
    getBounds: () => ({
      getWest: () => view.west,
      getEast: () => view.east,
      getSouth: () => view.south,
      getNorth: () => view.south + 0.05,
    }),
    getStyle: () => ({ layers: order }),
    getLayer: (id) => order.find((layer) => layer.id === id),
    getSource: (id) => sources.get(id),
    addSource: (id, { url = "" }) => sources.set(id, url),
    removeSource: (id) => sources.delete(id),
    addLayer: (layer, before) =>
      order.splice(
        order.findIndex(({ id }) => id === before),
        0,
        { id: layer.id, type: layer.type, layout: {} },
      ),
    removeLayer: (id) =>
      order.splice(
        order.findIndex((layer) => layer.id === id),
        1,
      ),
    setLayoutProperty: (id, _, value) =>
      value === "none" ? hidden.add(id) : hidden.delete(id),
  };
  const ids = () => order.map(({ id }) => id);
  return { map, view, sources, hidden, ids };
}
const NONE = new Set<string>();

describe("syncFloodAreas", () => {
  const overviews = PAINTED_AREAS.map((a) => areaSource(a.name, false));

  it("loads nothing while off, and lets go of everything when turned off", () => {
    const { map, sources, ids } = areaMap([]);
    syncFloodAreas(map, "light", false, NONE);
    expect(sources.size).toBe(0);
    syncFloodAreas(map, "light", true, NONE);
    expect([...sources.keys()]).toEqual(overviews);
    syncFloodAreas(map, "light", false, NONE);
    expect(sources.size).toBe(0);
    expect(ids()).toEqual(["warning-fill"]);
  });

  it("goes under the street names and our layers, over the streets", () => {
    const { map, ids } = areaMap([
      { id: "water-name", type: "symbol", text: true },
      { id: "building", type: "fill" },
      { id: "road", type: "line" },
      { id: "arrow", type: "symbol" },
      { id: "street-name", type: "symbol", text: true },
      { id: "city-name", type: "symbol", text: true },
    ]);
    syncFloodAreas(map, "light", true, NONE);
    expect(ids()).toEqual([
      "water-name",
      "building",
      "road",
      "arrow",
      ...overviews,
      "street-name",
      "city-name",
      "warning-fill",
    ]);
  });

  it("goes under our layers on a style without names", () => {
    const { map, ids } = areaMap([{ id: "background", type: "background" }]);
    syncFloodAreas(map, "dark", true, NONE);
    expect(ids()).toEqual(["background", ...overviews, "warning-fill"]);
  });

  it("loads the large image only close up and in view", () => {
    const { map, view, sources, hidden } = areaMap([]);
    const detail = areaSource("nw", true);
    view.zoom = 14;
    syncFloodAreas(map, "light", true, NONE);
    expect([...sources.keys()].sort()).toEqual([...overviews, detail].sort());
    // The overview stays until the large one is drawn.
    expect(hidden.size).toBe(0);
    syncFloodAreas(map, "light", true, new Set([detail]));
    expect([...hidden]).toEqual([areaSource("nw", false)]);
    view.zoom = 10;
    syncFloodAreas(map, "light", true, new Set([detail]));
    expect([...sources.keys()]).toEqual(overviews);
    expect(hidden.size).toBe(0);
  });
});

describe("isAreaSource", () => {
  it("knows an image of the areas from the basemap's sources", () => {
    expect(isAreaSource(areaSource("nw", true))).toBe(true);
    expect(isAreaSource("openmaptiles")).toBe(false);
    expect(isAreaSource(undefined)).toBe(false);
  });
});

/** `areaMap`, with events that the test fires. */
function liveMap() {
  const fake = areaMap([]);
  type Event = { sourceId?: string; sourceDataType?: string };
  type Entry = { type: string; listener: (e: Event) => void };
  const entries = new Set<Entry>();
  const map: LiveAreaMap = {
    ...fake.map,
    on: (type, listener) => {
      const entry = { type, listener };
      entries.add(entry);
      return { unsubscribe: () => entries.delete(entry) };
    },
  };
  const fire = (type: string, e: Event = {}) => {
    for (const entry of [...entries])
      if (entry.type === type) entry.listener(e);
  };
  const failures: boolean[] = [];
  const start = () =>
    controlFloodAreas(map, {
      scheme: () => "light",
      onFailed: (failed) => failures.push(failed),
    });
  return { ...fake, map, fire, entries, start, failed: () => failures.at(-1) };
}

describe("controlFloodAreas", () => {
  const overview = areaSource("nw", false);
  const detail = areaSource("nw", true);

  it("reports a failed image of its own, and nobody else's", () => {
    const { start, fire, failed } = liveMap();
    start();
    fire("error", { sourceId: "openmaptiles" });
    fire("error");
    expect(failed()).toBe(false);
    fire("error", { sourceId: overview });
    expect(failed()).toBe(true);
    // It stays so while the image is wanted.
    fire("moveend");
    expect(failed()).toBe(true);
  });

  it("forgets a failure once its image isn't wanted", () => {
    const { start, fire, failed, view } = liveMap();
    view.zoom = 14;
    start();
    fire("error", { sourceId: detail });
    expect(failed()).toBe(true);
    view.zoom = 10;
    fire("moveend");
    expect(failed()).toBe(false);
  });

  it("asks for the images again on a retry", () => {
    const { start, fire, failed, sources } = liveMap();
    const stop = start();
    fire("error", { sourceId: overview });
    stop();
    expect(failed()).toBe(false);
    expect(sources.size).toBe(0);
    start();
    expect(sources.has(overview)).toBe(true);
    expect(failed()).toBe(false);
  });

  it("hides an overview only after its large image was drawn", () => {
    const { start, fire, hidden, view } = liveMap();
    view.zoom = 14;
    start();
    fire("sourcedata", { sourceId: detail, sourceDataType: "content" });
    fire("render");
    expect(hidden.size).toBe(0);
    fire("sourcedata", { sourceId: detail, sourceDataType: "idle" });
    // Not while the map is drawing.
    expect(hidden.size).toBe(0);
    fire("render");
    expect([...hidden]).toEqual([overview]);
  });

  it("starts over on a new style", () => {
    const { map, start, fire, failed, hidden, sources, view } = liveMap();
    view.zoom = 14;
    start();
    fire("sourcedata", { sourceId: detail, sourceDataType: "idle" });
    fire("render");
    fire("error", { sourceId: areaSource("ne", false) });
    // The old style takes its layers and sources with it.
    syncFloodAreas(map, "light", false, NONE);
    hidden.clear();
    fire("style.load");
    expect(sources.has(detail)).toBe(true);
    expect(hidden.size).toBe(0);
    expect(failed()).toBe(false);
  });

  it("leaves nothing behind when it stops", () => {
    const { start, fire, entries, sources } = liveMap();
    const stop = start();
    fire("sourcedata", { sourceId: overview, sourceDataType: "idle" });
    stop();
    expect(sources.size).toBe(0);
    fire("render");
    expect(sources.size).toBe(0);
    expect(entries.size).toBe(0);
  });

  it("doesn't touch a map that is gone", () => {
    const { start, sources } = liveMap();
    const stop = start();
    const before = sources.size;
    stop(true);
    expect(sources.size).toBe(before);
  });
});
