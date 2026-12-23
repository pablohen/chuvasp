import "maplibre-gl/dist/maplibre-gl.css";
import { useComputedColorScheme } from "@mantine/core";
import type { FeatureCollection, MultiPolygon, Point } from "geojson";
import {
  type CircleLayerSpecification,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LineLayerSpecification,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useMemo, useRef, useState } from "react";
import { shortMoment } from "~/lib/dates";
import { autoHideAttribution } from "~/lib/map-attribution";
import { toFloodFeatures } from "~/features/floods/components/floods";
import { drawFloodIcon, FLOOD_ICONS } from "~/features/floods/icons";
import {
  drawLevelIcon,
  type LevelIcon,
  levelIconOf,
} from "~/features/levels/icons";
import { NO_RISK_JUDGEMENT, trendText } from "~/features/levels/text";
import {
  FLOOD_COLOR,
  HALO,
  LEVEL_COLOR,
  NEUTRAL,
  RAIN_COLORS,
  type Scheme,
  WARNING_COLORS,
} from "../bands";
import metroCities from "../metro-cities.json";
import type { Flood, LevelStation, Station, Warning } from "../schemas";
import { type Band, bandOf, rainOf, shortName } from "../view";
import type { RainWindow } from "../windows";
import { MapNotice } from "./MapNotice";

// MapLibre resolves its worker relative to its own module URL, which breaks
// once Vite rebundles it; point it at the published worker instead.
setWorkerUrl(workerUrl);

/** OpenFreeMap's styles, free and keyless. */
const STYLE_URL = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;
/** Stands in when OpenFreeMap can't be reached: the stations still show. */
const plainStyle = (scheme: Scheme): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": scheme === "dark" ? "#0c0c0c" : "#f8f4f0" },
    },
  ],
});
/** The metro area: [west, south, east, north]. */
const METRO_BOUNDS: [number, number, number, number] = [
  -47.25, -24.1, -45.65, -23.15,
];
const SOURCE = "stations";
const LAYER = "stations";
const LEVELS = "levels";
const WARNING = "warning";
const FLOODS = "floods";
const FLOOD_LINE = "floods-line";
const FLOOD_HIT = "floods-hit";
const STATION_ZOOM = 12;
/** How far from a dot a tap still counts: dry ones are 8 px wide. */
const TAP_PX = 14;
/** Level icons sit this far right of their station, times their size. */
const LEVEL_SHIFT_PX = 18;
/** Zoom and icon size, interpolated in between. */
const LEVEL_SIZES = [
  [8, 0.6],
  [13, 1.1],
] as const;

/** The same for flood squares; the chosen one is larger. */
const FLOOD_SIZES = [
  [8, 0.6],
  [13, 1],
] as const;

function levelShift(zoom: number): number {
  const [[z0, s0], [z1, s1]] = LEVEL_SIZES;
  const t = Math.min(1, Math.max(0, (zoom - z0) / (z1 - z0)));
  return LEVEL_SHIFT_PX * (s0 + t * (s1 - s0));
}

/** The panel covers the left on desktop and the bottom 45% on phones. */
function panelPadding(container: HTMLElement) {
  return container.clientWidth >= 768
    ? { left: 372, top: 16, right: 16, bottom: 16 }
    : { left: 8, top: 8, right: 8, bottom: window.innerHeight * 0.45 + 8 };
}

/** Drawing order and paint key: silent -1, dry 0, then the rain bands. */
const level = (band: Band) =>
  band === "silent" ? -1 : band === "dry" ? 0 : band;

type Props = { level: number; mm: number };

function toFeatures(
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

function circlePaint(scheme: Scheme): CircleLayerSpecification["paint"] {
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
      8,
      byLevel(2.5, 2.5, [4.5, 5.5, 6.5, 8, 9.5]),
      13,
      byLevel(5, 5, [9, 10, 12, 14, 16]),
    ],
  };
}

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const amount = (mm: number | null) =>
  mm === null ? "sem dados" : `${NUMBER.format(mm)} mm`;

function toLevelFeatures(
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

/** The municipalities a warning covers. */
function toArea(
  warning: Warning | undefined,
): FeatureCollection<MultiPolygon, { severity: number }> {
  const rings = metroCities as unknown as Record<string, [number, number][][]>;
  return {
    type: "FeatureCollection",
    features: (warning?.cities ?? []).map((code) => ({
      type: "Feature",
      geometry: {
        type: "MultiPolygon",
        coordinates: (rings[code] ?? []).map((ring) => [ring]),
      },
      properties: { severity: warning?.severity ?? 1 },
    })),
  };
}

/** Adds our images, sources and layers to a style that has just loaded. */
function addLayers(
  map: MapLibreMap,
  scheme: Scheme,
  data: {
    features: ReturnType<typeof toFeatures>;
    levelFeatures: ReturnType<typeof toLevelFeatures>;
    area: ReturnType<typeof toArea>;
    floodFeatures: ReturnType<typeof toFloodFeatures>;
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
    paint: { "line-color": color, "line-width": 1.5 },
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
      "icon-size": [
        "interpolate",
        ["linear"],
        ["zoom"],
        ...LEVEL_SIZES[0],
        ...LEVEL_SIZES[1],
      ],
      // Most level stations share their spot with a rain one.
      "icon-offset": [LEVEL_SHIFT_PX, 0],
      // Every station shows, however crowded; moving ones on top.
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "moving"],
    },
  });
  addFloods(map, scheme, data.floodFeatures);
}

/**
 * Floods, above everything else: the most urgent. A line means "somewhere on
 * this street", so it never gets a square.
 */
function addFloods(
  map: MapLibreMap,
  scheme: Scheme,
  data: ReturnType<typeof toFloodFeatures>,
) {
  const chosen = (yes: number, no: number): ExpressionSpecification => [
    "case",
    ["get", "chosen"],
    yes,
    no,
  ];
  const fainter: ExpressionSpecification = [
    "match",
    ["get", "icon"],
    "ended",
    0.6,
    1,
  ];
  const line: Omit<LineLayerSpecification, "id"> = {
    type: "line",
    source: FLOODS,
    filter: ["!=", ["geometry-type"], "Point"],
    layout: { "line-sort-key": ["get", "order"], "line-join": "round" },
  };
  map.addSource(FLOODS, { type: "geojson", data });
  map.addLayer({
    ...line,
    id: `${FLOOD_LINE}-halo`,
    paint: {
      "line-color": HALO[scheme],
      "line-width": chosen(10, 7),
      "line-opacity": 0.8,
    },
  });
  map.addLayer({
    ...line,
    id: FLOOD_LINE,
    paint: {
      "line-color": FLOOD_COLOR[scheme],
      "line-width": chosen(6, 4),
      "line-dasharray": [2, 1],
      "line-opacity": fainter,
    },
  });
  // Invisible, and wide enough for a finger.
  map.addLayer({
    ...line,
    id: FLOOD_HIT,
    paint: { "line-width": 2 * TAP_PX, "line-opacity": 0 },
  });
  for (const icon of FLOOD_ICONS)
    map.addImage(
      `flood-${icon}`,
      drawFloodIcon(icon, FLOOD_COLOR[scheme], HALO[scheme]),
      { pixelRatio: 2 },
    );
  map.addLayer({
    id: FLOODS,
    type: "symbol",
    source: FLOODS,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "icon-image": ["concat", "flood-", ["get", "icon"]],
      "icon-size": [
        "interpolate",
        ["linear"],
        ["zoom"],
        ...FLOOD_SIZES.flatMap(([zoom, size]) => [
          zoom,
          chosen(size * 1.4, size),
        ]),
      ] as unknown as ExpressionSpecification,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "order"],
    },
    paint: { "icon-opacity": fainter },
  });
}

/** Popup body, built from DOM nodes and text: names come from SIBH. */
function popupContent(s: Station | LevelStation): HTMLElement {
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text: string,
    style: Partial<CSSStyleDeclaration> = {},
  ) => {
    const node = document.createElement(tag);
    node.textContent = text;
    Object.assign(node.style, style);
    return node;
  };
  const dimmed = { color: "var(--mantine-color-dimmed)" };
  const root = document.createElement("div");
  root.style.font = "13px/1.45 var(--mantine-font-family)";
  root.append(
    el("div", shortName(s.name, s.city), {
      fontWeight: "700",
      fontSize: "14px",
      paddingRight: "14px",
    }),
    el("div", `${s.city} · ${s.owner}`, dimmed),
  );
  const lastReading = el(
    "div",
    `Última leitura: ${shortMoment(new Date(s.lastAt))} (Brasília)`,
    dimmed,
  );
  if ("trend" in s) {
    root.append(
      el("div", trendText(s), { fontWeight: "600", margin: "8px 0 2px" }),
      el("div", NO_RISK_JUDGEMENT, {
        ...dimmed,
        marginBottom: "8px",
      }),
      lastReading,
    );
    return root;
  }
  const rows = document.createElement("dl");
  Object.assign(rows.style, {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    gap: "2px 12px",
    margin: "8px 0",
  });
  for (const [label, mm] of [
    ["Última 1 h", s.h1],
    ["Últimas 6 h", s.h6],
    ["Últimas 24 h", s.h24],
  ] as const)
    rows.append(
      el("dt", label, dimmed),
      el("dd", amount(mm), { margin: "0", fontWeight: "600" }),
    );
  root.append(rows, lastReading);
  return root;
}

type MapProps = {
  stations: Station[];
  window: RainWindow;
  levels: LevelStation[];
  selected: Station | LevelStation | undefined;
  onSelect: (id: string | undefined) => void;
  floods: Flood[];
  selectedFlood: string | undefined;
  onSelectFlood: (id: string) => void;
  nowMs: number;
  /** The warning whose area is drawn. */
  warning: Warning | undefined;
  /** An area to show; `nonce` changes on every request. */
  focus: {
    bounds: [number, number, number, number];
    nonce: number;
    maxZoom?: number;
  } | null;
  /** The visitor's position; `nonce` changes on every request. */
  visitor: { lat: number; lon: number; nonce: number } | null;
};

/** Rain map. Browser-only: load it through React.lazy behind <ClientOnly>. */
export default function RainMap({
  stations,
  window: rainWindow,
  levels,
  selected,
  onSelect,
  floods,
  selectedFlood,
  onSelectFlood,
  nowMs,
  warning,
  focus,
  visitor,
}: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const popupBody = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  const [plain, setPlain] = useState(false);
  // Client-only component: read the scheme now, not after an effect.
  const scheme = useComputedColorScheme("light", {
    getInitialValueInEffect: false,
  });
  const styleScheme = useRef(scheme);
  /** Whether the current style has loaded. */
  const styled = useRef(false);
  const features = useMemo(
    () => toFeatures(stations, rainWindow),
    [stations, rainWindow],
  );
  const levelFeatures = useMemo(() => toLevelFeatures(levels), [levels]);
  const area = useMemo(() => toArea(warning), [warning]);
  const floodFeatures = useMemo(
    () => toFloodFeatures(floods, selectedFlood, nowMs),
    [floods, selectedFlood, nowMs],
  );
  const now = {
    features,
    levelFeatures,
    area,
    floodFeatures,
    onSelect,
    onSelectFlood,
    selected,
  };
  // The latest props, for handlers registered once.
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    if (!containerRef.current) return;
    styled.current = false;
    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLE_URL[styleScheme.current],
      bounds: METRO_BOUNDS,
      fitBoundsOptions: { padding: panelPadding(containerRef.current) },
      attributionControl: {
        compact: true,
        customAttribution:
          'Chuva e rios: <a href="https://cth.daee.sp.gov.br/sibh/" target="_blank" rel="noreferrer">SIBH / SP Águas</a> | Alagamentos: <a href="https://www.cgesp.org/" target="_blank" rel="noreferrer">CGE</a>, em ruas do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      },
      locale: {
        "NavigationControl.ZoomIn": "Aproximar",
        "NavigationControl.ZoomOut": "Afastar",
        "Popup.Close": "Fechar",
      },
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");

    let cancelAutoHide = () => {};
    map.on("load", () => {
      cancelAutoHide = autoHideAttribution(map.getContainer());
    });
    map.on("error", () => {
      // Once a style is in, errors are single tiles: nothing to replace.
      if (styled.current) return;
      styled.current = true;
      setPlain(true);
      map.setStyle(plainStyle(styleScheme.current));
    });
    // Not "load", which waits for every basemap tile.
    map.on("style.load", () => {
      styled.current = true;
      if (!map.getSource(SOURCE))
        addLayers(map, styleScheme.current, latest.current);
      setReady(true);
    });
    map.on("click", ({ point }) => {
      if (!map.getLayer(LAYER)) return;
      const at = (
        box: Parameters<typeof map.queryRenderedFeatures>[0],
        ...layers: string[]
      ) => map.queryRenderedFeatures(box, { layers });
      type Hit = ReturnType<typeof at>[number];
      const distance = (f: Hit) => {
        const drawn = map.project(
          (f.geometry as Point).coordinates as [number, number],
        );
        if (f.layer.id === LEVELS) drawn.x += levelShift(map.getZoom());
        return drawn.dist(point);
      };
      const closest = (...layers: string[]) =>
        at(
          [
            [point.x - TAP_PX, point.y - TAP_PX],
            [point.x + TAP_PX, point.y + TAP_PX],
          ],
          ...layers,
        ).sort((a, b) => distance(a) - distance(b) || byOrder(a, b))[0];
      // Several floods can share a corner, and the query doesn't return the
      // one drawn on top first.
      const byOrder = (a: Hit, b: Hit) =>
        Number(b.properties.order ?? 0) - Number(a.properties.order ?? 0);
      const topFlood = (layer: string) => at(point, layer).sort(byOrder)[0];
      // The mark under the pointer, else the closest one in reach; floods
      // first.
      const hit =
        topFlood(FLOODS) ??
        topFlood(FLOOD_LINE) ??
        at(point, LEVELS, LAYER)[0] ??
        closest(FLOODS) ??
        topFlood(FLOOD_HIT) ??
        closest(LEVELS, LAYER);
      if (!hit) return;
      const id = String(hit.properties.id);
      if (hit.source === FLOODS) latest.current.onSelectFlood(id);
      else latest.current.onSelect(id);
    });
    for (const layer of [LAYER, LEVELS, FLOODS, FLOOD_HIT]) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }
    return () => {
      cancelAutoHide();
      setReady(false);
      popupRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const set = (id: string, data: FeatureCollection) =>
      mapRef.current?.getSource<GeoJSONSource>(id)?.setData(data);
    set(SOURCE, features);
    set(LEVELS, levelFeatures);
    set(WARNING, area);
  }, [ready, features, levelFeatures, area]);

  useEffect(() => {
    if (ready)
      mapRef.current?.getSource<GeoJSONSource>(FLOODS)?.setData(floodFeatures);
  }, [ready, floodFeatures]);

  // The theme changed: swap the basemap. "style.load" adds our layers again,
  // so the swap must not be a diff, which wouldn't fire it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || styleScheme.current === scheme) return;
    styleScheme.current = scheme;
    // Until it loads, an error means falling back to the plain style.
    styled.current = false;
    setPlain(false);
    map.setStyle(STYLE_URL[scheme], { diff: false });
  }, [ready, scheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !focus) return;
    map.fitBounds(focus.bounds, {
      padding: panelPadding(map.getContainer()),
      // easeTo leaves its padding on the map; without this they add up.
      absolutePadding: true,
      maxZoom: focus.maxZoom ?? STATION_ZOOM,
      duration: 800,
    });
  }, [ready, focus]);

  // Open the selected station once per selection: refreshed readings must
  // not move the map.
  const selectedId = selected?.id;
  useEffect(() => {
    const map = mapRef.current;
    const station = latest.current.selected;
    if (!ready || !map || !selectedId || !station) return;
    const at: [number, number] = [station.lon, station.lat];
    const body = document.createElement("div");
    body.append(popupContent(station));
    popupBody.current = body;
    const popup = new Popup({
      maxWidth: "280px",
      anchor: "bottom",
      offset: 10,
      closeOnClick: false,
    })
      .setLngLat(at)
      .setDOMContent(body)
      .addTo(map);
    popup.on("close", () => {
      // Closed by the visitor, not replaced by another station.
      if (popupRef.current === popup) latest.current.onSelect(undefined);
    });
    popupRef.current = popup;
    const container = map.getContainer();
    const padding = panelPadding(container);
    const visible = container.clientHeight - padding.top - padding.bottom;
    map.easeTo({
      center: at,
      zoom: Math.max(map.getZoom(), STATION_ZOOM),
      padding,
      // Leave room for the popup above the station.
      offset: [0, Math.max(0, visible / 2 - 32)],
      duration: 600,
    });
    return () => {
      popupRef.current = null;
      popup.remove();
    };
  }, [ready, selectedId]);

  // New readings: setDOMContent would steal the keyboard focus.
  useEffect(() => {
    if (selected) popupBody.current?.replaceChildren(popupContent(selected));
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !visitor) return;
    const at: [number, number] = [visitor.lon, visitor.lat];
    const marker = new Marker({ color: "#c2255c" }).setLngLat(at).addTo(map);
    marker.getElement().setAttribute("aria-label", "Sua localização");
    map.easeTo({
      center: at,
      zoom: STATION_ZOOM,
      padding: panelPadding(map.getContainer()),
      duration: 800,
    });
    return () => {
      marker.remove();
    };
  }, [ready, visitor]);

  return (
    <>
      <section
        ref={containerRef}
        style={{ position: "absolute", inset: 0 }}
        aria-label="Mapa da chuva, dos rios e dos alagamentos"
      />
      {plain && (
        <MapNotice>
          O mapa de fundo não carregou. As estações continuam visíveis.
        </MapNotice>
      )}
    </>
  );
}
