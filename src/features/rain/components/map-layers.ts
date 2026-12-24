import type { FeatureCollection, Geometry, MultiPolygon, Point } from "geojson";
import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  ImageSourceSpecification,
  LineLayerSpecification,
  Map as MapLibreMap,
  RasterLayerSpecification,
} from "maplibre-gl";
import { AREA_OPACITY, PAINTED_AREAS } from "~/features/floods/areas";
import type { toFloodFeatures } from "~/features/floods/components/floods";
import {
  drawFloodCross,
  drawFloodIcon,
  FLOOD_ICONS,
  FLOOD_LINES,
  type FloodIcon,
} from "~/features/floods/icons";
import {
  drawLevelIcon,
  type LevelIcon,
  levelIconOf,
} from "~/features/levels/icons";
import {
  FLOOD_COLOR,
  HALO,
  LEVEL_COLOR,
  NEUTRAL,
  RAIN_COLORS,
  type Scheme,
  WARNING_COLORS,
} from "../bands";
import type { CityShapes } from "~/features/area/shapes";
import type { LevelStation, Station, Warning } from "../schemas";
import { type Band, bandOf, rainOf } from "../view";
import type { RainWindow } from "../windows";

export const SOURCE = "stations";
export const LAYER = "stations";
export const LEVELS = "levels";
export const WARNING = "warning";
/** How far from a dot a tap still counts: dry ones are 8 px wide. */
const TAP_PX = 14;
/** Level icons sit this far right of their station, times their size. */
const LEVEL_SHIFT_PX = 18;
/** Zoom and icon size, interpolated in between. */
export const LEVEL_SIZES = [
  [5, 0.35],
  [8, 0.6],
  [13, 1.1],
] as const;

export function levelShift(zoom: number): number {
  const [far, middle, close] = LEVEL_SIZES;
  const [[z0, s0], [z1, s1]] =
    zoom < middle[0] ? [far, middle] : [middle, close];
  const t = Math.min(1, Math.max(0, (zoom - z0) / (z1 - z0)));
  return LEVEL_SHIFT_PX * (s0 + t * (s1 - s0));
}

/** Drawing order and paint key: silent -1, dry 0, then the rain bands. */
const level = (band: Band) =>
  band === "silent" ? -1 : band === "dry" ? 0 : band;

type Props = { level: number; mm: number };

export function toFeatures(
  stations: Station[],
  w: RainWindow,
): FeatureCollection<Point, Props> {
  return {
    type: "FeatureCollection",
    features: stations.map((s) => {
      const mm = rainOf(s, w);
      return {
        type: "Feature",
        id: Number(s.id),
        geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        properties: { id: s.id, level: level(bandOf(mm, w)), mm: mm ?? -1 },
      };
    }),
  };
}

export function circlePaint(scheme: Scheme): CircleLayerSpecification["paint"] {
  const neutral = NEUTRAL[scheme];
  const rain = RAIN_COLORS[scheme];
  const byLevel = (
    silent: string | number,
    dry: string | number,
    bands: readonly (string | number)[],
  ): ExpressionSpecification =>
    [
      "match",
      ["get", "level"],
      -1,
      silent,
      0,
      dry,
      ...bands.slice(0, 4).flatMap((v, i) => [i + 1, v]),
      bands[4],
    ] as unknown as ExpressionSpecification;
  return {
    "circle-color": byLevel(neutral, neutral, rain),
    "circle-opacity": byLevel(0, 1, [1, 1, 1, 1, 1]),
    "circle-stroke-color": byLevel(
      neutral,
      HALO[scheme],
      rain.map(() => HALO[scheme]),
    ),
    "circle-stroke-width": 1.5,
    "circle-radius": [
      "interpolate",
      ["linear"],
      ["zoom"],
      // The whole state, with a thousand stations.
      5,
      byLevel(1.5, 1.5, [3, 3.5, 4.5, 5.5, 6.5]),
      8,
      byLevel(2.5, 2.5, [4.5, 5.5, 6.5, 8, 9.5]),
      13,
      byLevel(5, 5, [9, 10, 12, 14, 16]),
    ],
  };
}

export function toLevelFeatures(
  levels: LevelStation[],
): FeatureCollection<Point, { id: string; icon: LevelIcon; moving: number }> {
  return {
    type: "FeatureCollection",
    features: levels.map((s) => ({
      type: "Feature",
      id: Number(s.id),
      geometry: { type: "Point", coordinates: [s.lon, s.lat] },
      properties: {
        id: s.id,
        icon: levelIconOf(s.trend),
        moving: s.trend === "rising" ? 2 : s.trend === "falling" ? 1 : 0,
      },
    })),
  };
}

/** The municipalities a warning covers; none before the borders load. */
export function toArea(
  warning: Warning | undefined,
  shapes: CityShapes | null,
): FeatureCollection<MultiPolygon, { severity: number }> {
  return {
    type: "FeatureCollection",
    features: ((shapes && warning?.cities) || []).map((code) => ({
      type: "Feature",
      geometry: {
        type: "MultiPolygon",
        coordinates: (shapes?.[code] ?? []).map((ring) => [ring]),
      },
      properties: { severity: warning?.severity ?? 1 },
    })),
  };
}

/** Adds our images, sources and layers to a style that has just loaded. */
export function addLayers(
  map: MapLibreMap,
  scheme: Scheme,
  data: {
    features: ReturnType<typeof toFeatures>;
    levelFeatures: ReturnType<typeof toLevelFeatures>;
    area: ReturnType<typeof toArea>;
    floodFeatures: FloodFeatures;
  },
) {
  const [mild, high, extreme] = WARNING_COLORS[scheme];
  const color: ExpressionSpecification = [
    "match",
    ["get", "severity"],
    1,
    mild,
    2,
    high,
    extreme,
  ];
  map.addSource(WARNING, { type: "geojson", data: data.area });
  map.addLayer({
    id: `${WARNING}-fill`,
    type: "fill",
    source: WARNING,
    paint: { "fill-color": color, "fill-opacity": 0.12 },
  });
  map.addLayer({
    id: `${WARNING}-line`,
    type: "line",
    source: WARNING,
    paint: {
      "line-color": color, // Thinner over the state: a warning may cover hundreds of cities.
      "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.5, 9, 1.5],
    },
  });
  map.addSource(SOURCE, { type: "geojson", data: data.features });
  map.addLayer({
    id: LAYER,
    type: "circle",
    source: SOURCE,
    paint: circlePaint(scheme),
    // The wettest on top.
    layout: { "circle-sort-key": ["get", "mm"] },
  });
  for (const icon of ["rising", "steady", "falling", "none"] as const)
    map.addImage(
      `level-${icon}`,
      drawLevelIcon(icon, LEVEL_COLOR[scheme], HALO[scheme]),
      { pixelRatio: 2 },
    );
  map.addSource(LEVELS, { type: "geojson", data: data.levelFeatures });
  map.addLayer({
    id: LEVELS,
    type: "symbol",
    source: LEVELS,
    layout: {
      "icon-image": ["concat", "level-", ["get", "icon"]],
      "icon-size": ["interpolate", ["linear"], ["zoom"], ...LEVEL_SIZES.flat()],
      // Most level stations share their spot with a rain one.
      "icon-offset": [LEVEL_SHIFT_PX, 0],
      // Every station shows, however crowded; moving ones on top.
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "moving"],
    },
  });
  addFloodLayers(map, scheme, data.floodFeatures);
}

const FLOODS = "floods";
const FLOOD_HIT = "floods-hit";
const FLOOD_CROSS = "floods-cross";
const lineLayer = (icon: FloodIcon) => `floods-line-${icon}`;
/** What a flood's street is drawn with. */
const FLOOD_LINE_LAYERS = [...FLOOD_ICONS.map(lineLayer), FLOOD_CROSS];
/** The layers a pointer can choose a flood on. */
export const FLOOD_TAP_LAYERS = [FLOODS, FLOOD_CROSS, FLOOD_HIT];
/** Zoom and square size; the chosen one is larger. */
const FLOOD_SIZES = [
  [8, 0.6],
  [13, 1],
] as const;

type FloodFeatures = ReturnType<typeof toFloodFeatures>;

/**
 * Floods, with their own source and images, for any map: call it whenever a
 * style loads. A line means "somewhere on this street", so it never gets a
 * square; its form tells the state.
 */
export function addFloodLayers(
  map: MapLibreMap,
  scheme: Scheme,
  data: FloodFeatures,
) {
  const chosen = (yes: number, no: number): ExpressionSpecification => [
    "case",
    ["get", "chosen"],
    yes,
    no,
  ];
  const sizes = (scale: number) =>
    [
      "interpolate",
      ["linear"],
      ["zoom"],
      ...FLOOD_SIZES.flatMap(([zoom, size]) => [
        zoom,
        chosen(size * scale * 1.4, size * scale),
      ]),
    ] as unknown as ExpressionSpecification;
  const line = {
    type: "line",
    source: FLOODS,
    filter: ["!=", ["geometry-type"], "Point"],
    layout: { "line-sort-key": ["get", "order"], "line-join": "round" },
  } satisfies Omit<LineLayerSpecification, "id">;
  const state = (icon: FloodIcon): FilterSpecification => [
    "all",
    ["!=", ["geometry-type"], "Point"],
    ["==", ["get", "icon"], icon],
  ];
  map.addSource(FLOODS, { type: "geojson", data });
  map.addLayer({
    ...line,
    id: "floods-halo",
    paint: {
      "line-color": HALO[scheme],
      "line-width": chosen(10, 7),
      "line-opacity": 0.8,
    },
  });
  // A dash can't depend on the feature, so each state has a layer.
  for (const icon of FLOOD_ICONS) {
    const { dash, width, round } = FLOOD_LINES[icon];
    map.addLayer({
      ...line,
      id: lineLayer(icon),
      filter: state(icon),
      layout: { ...line.layout, "line-cap": round ? "round" : "butt" },
      paint: {
        "line-color": FLOOD_COLOR[scheme],
        "line-width": chosen(width * 1.5, width),
        "line-dasharray": dash,
      },
    });
    map.addImage(
      `flood-${icon}`,
      drawFloodIcon(icon, FLOOD_COLOR[scheme], HALO[scheme]),
      { pixelRatio: 2 },
    );
  }
  map.addImage(FLOOD_CROSS, drawFloodCross(FLOOD_COLOR[scheme], HALO[scheme]), {
    pixelRatio: 2,
  });
  map.addLayer({
    id: FLOOD_CROSS,
    type: "symbol",
    source: FLOODS,
    filter: state("impassable"),
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 70,
      "icon-image": FLOOD_CROSS,
      "icon-size": sizes(1),
      "icon-rotation-alignment": "viewport",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
  // Invisible, and wide enough for a finger.
  map.addLayer({
    ...line,
    id: FLOOD_HIT,
    paint: { "line-width": 2 * TAP_PX, "line-opacity": 0 },
  });
  map.addLayer({
    id: FLOODS,
    type: "symbol",
    source: FLOODS,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "icon-image": ["concat", "flood-", ["get", "icon"]],
      "icon-size": sizes(1),
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "order"],
    },
    paint: { "icon-opacity": ["match", ["get", "icon"], "ended", 0.6, 1] },
  });
}

export function setFloodData(map: MapLibreMap, data: FloodFeatures) {
  map.getSource<GeoJSONSource>(FLOODS)?.setData(data);
}

/** From here on the overview would look blocky. */
const DETAIL_ZOOM = 12;
const AREA_PREFIX = "flood-area";
/** The source, and the layer, of one of the images. */
export const areaSource = (name: string, detail: boolean) =>
  `${AREA_PREFIX}-${name}-${detail ? "detail" : "overview"}`;
export const isAreaSource = (id: string | undefined): id is string =>
  id?.startsWith(AREA_PREFIX) ?? false;

/** What `syncFloodAreas` needs of a map. */
export type AreaMap = {
  getZoom(): number;
  getBounds(): Record<
    "getWest" | "getEast" | "getSouth" | "getNorth",
    () => number
  >;
  getStyle(): { layers: { id: string; type: string; layout?: object }[] };
  getLayer(id: string): unknown;
  getSource(id: string): unknown;
  addSource(id: string, source: ImageSourceSpecification): unknown;
  removeSource(id: string): unknown;
  addLayer(layer: RasterLayerSpecification, before: string): unknown;
  removeLayer(id: string): unknown;
  setLayoutProperty(
    id: string,
    name: "visibility",
    value: "visible" | "none",
  ): unknown;
};

/**
 * Under every layer of ours and the basemap's names, over its streets. The
 * dark style has a water name below the buildings, hence the last fill.
 */
function belowNames(map: AreaMap): string {
  const ours = `${WARNING}-fill`;
  const { layers } = map.getStyle();
  const basemap = layers.slice(
    0,
    layers.findIndex(({ id }) => id === ours),
  );
  const lastFill = basemap.findLastIndex(({ type }) => type.startsWith("fill"));
  const name = basemap.find(
    ({ type, layout }, i) =>
      i > lastFill && type === "symbol" && layout && "text-field" in layout,
  );
  return name?.id ?? ours;
}

/**
 * Loads the images of the estimated flood areas that this view needs, and
 * drops the others: a large one takes 35 MB of memory. An overview stays
 * until its large image is in `drawn`. Does nothing before `addLayers`.
 */
export function syncFloodAreas(
  map: AreaMap,
  scheme: Scheme,
  on: boolean,
  drawn: ReadonlySet<string>,
) {
  if (!map.getLayer(`${WARNING}-fill`)) return;
  const view = map.getBounds();
  const close = map.getZoom() >= DETAIL_ZOOM;
  for (const area of PAINTED_AREAS) {
    const [[west, north], , [east, south]] = area.coordinates;
    const inView =
      west < view.getEast() &&
      east > view.getWest() &&
      south < view.getNorth() &&
      north > view.getSouth();
    const overview = areaSource(area.name, false);
    const detail = areaSource(area.name, true);
    for (const [id, url, wanted] of [
      [overview, area.overviewUrl, on],
      [detail, area.url, on && close && inView],
    ] as const) {
      const there = Boolean(map.getSource(id));
      if (wanted && !there) {
        map.addSource(id, {
          type: "image",
          url,
          coordinates: area.coordinates,
        });
        map.addLayer(
          {
            id,
            type: "raster",
            source: id,
            paint: {
              "raster-opacity": AREA_OPACITY[scheme],
              "raster-fade-duration": 0,
            },
          },
          belowNames(map),
        );
      } else if (!wanted && there) {
        map.removeLayer(id);
        map.removeSource(id);
      }
    }
    if (on)
      map.setLayoutProperty(
        overview,
        "visibility",
        map.getSource(detail) && drawn.has(detail) ? "none" : "visible",
      );
  }
}

type AreaEvent = { sourceId?: string; sourceDataType?: string };
/** What `controlFloodAreas` needs of a map. */
export type LiveAreaMap = AreaMap & {
  on(
    type: "moveend" | "style.load" | "sourcedata" | "render" | "error",
    listener: (event: AreaEvent) => void,
  ): { unsubscribe(): void };
};

/**
 * Keeps the areas on the map while the view and the style change, and reports
 * whether an image failed. Returns how to take them off again; with a map
 * that was removed, images and all, pass true.
 */
export function controlFloodAreas(
  map: LiveAreaMap,
  {
    scheme,
    onFailed,
  }: { scheme: () => Scheme; onFailed: (failed: boolean) => void },
): (gone?: boolean) => void {
  const drawn = new Set<string>();
  const failed = new Set<string>();
  let changed = false;
  const sync = () => {
    changed = false;
    syncFloodAreas(map, scheme(), true, drawn);
    for (const ids of [drawn, failed])
      for (const id of ids) if (!map.getSource(id)) ids.delete(id);
    onFailed(failed.size > 0);
  };
  const subscriptions = [
    map.on("moveend", sync),
    // A new style starts without the images.
    map.on("style.load", () => {
      drawn.clear();
      failed.clear();
      sync();
    }),
    map.on("sourcedata", ({ sourceId, sourceDataType }) => {
      if (sourceDataType !== "idle" || !isAreaSource(sourceId)) return;
      drawn.add(sourceId);
      changed = true;
    }),
    // "idle" comes while MapLibre draws, so the overview is hidden after that:
    // for one frame both show, and their overlap is darker.
    map.on("render", () => {
      if (changed) sync();
    }),
    map.on("error", ({ sourceId }) => {
      if (!isAreaSource(sourceId)) return;
      failed.add(sourceId);
      onFailed(true);
    }),
  ];
  sync();
  return (gone = false) => {
    for (const subscription of subscriptions) subscription.unsubscribe();
    onFailed(false);
    if (!gone) syncFloodAreas(map, scheme(), false, drawn);
  };
}

type Pixel = { x: number; y: number };
type Pair = [number, number];
type Hit = {
  layer: { id: string };
  geometry: Geometry;
  properties: Record<string, unknown> | null;
};
/** What `pickHit` needs of a map. */
export type TapMap = {
  getZoom(): number;
  getLayer(id: string): unknown;
  project(at: Pair): Pixel;
  queryRenderedFeatures(
    at: Pair | [Pair, Pair],
    options: { layers: string[] },
  ): Hit[];
};

/**
 * What a tap chooses: the mark under the pointer, else the closest one in
 * reach; floods first. Layers the map doesn't have are left out.
 */
export function pickHit(
  map: TapMap,
  point: Pixel,
): { kind: "flood" | "station"; id: string } | undefined {
  const at = (
    where: Parameters<TapMap["queryRenderedFeatures"]>[0],
    ids: string[],
  ) => {
    const layers = ids.filter((id) => map.getLayer(id));
    return layers.length > 0
      ? map.queryRenderedFeatures(where, { layers })
      : [];
  };
  const under: Pair = [point.x, point.y];
  // Several floods can share a corner, and the query doesn't return the one
  // drawn on top first.
  const order = (f: Hit) => Number(f.properties?.order ?? 0);
  const byOrder = (a: Hit, b: Hit) => order(b) - order(a);
  const distance = (f: Hit) => {
    const drawn = map.project(
      (f.geometry as Point).coordinates as [number, number],
    );
    const shift = f.layer.id === LEVELS ? levelShift(map.getZoom()) : 0;
    return Math.hypot(drawn.x + shift - point.x, drawn.y - point.y);
  };
  const flood = (...ids: string[]) => at(under, ids).sort(byOrder)[0];
  const closest = (...ids: string[]) =>
    at(
      [
        [point.x - TAP_PX, point.y - TAP_PX],
        [point.x + TAP_PX, point.y + TAP_PX],
      ],
      ids,
    ).sort((a, b) => distance(a) - distance(b) || byOrder(a, b))[0];
  const hit =
    flood(FLOODS) ??
    flood(...FLOOD_LINE_LAYERS) ??
    at(under, [LEVELS, LAYER])[0] ??
    closest(FLOODS) ??
    flood(FLOOD_HIT) ??
    closest(LEVELS, LAYER);
  if (hit?.properties?.id === undefined) return undefined;
  const station = hit.layer.id === LEVELS || hit.layer.id === LAYER;
  return {
    kind: station ? "station" : "flood",
    id: String(hit.properties.id),
  };
}
