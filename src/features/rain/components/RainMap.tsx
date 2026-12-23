import "maplibre-gl/dist/maplibre-gl.css";
import { useComputedColorScheme } from "@mantine/core";
import type { FeatureCollection } from "geojson";
import {
  type GeoJSONSource,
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
import { NO_RISK_JUDGEMENT, trendText } from "~/features/levels/text";
import type { Scheme } from "../bands";
import type { Flood, LevelStation, Station, Warning } from "../schemas";
import { shortName } from "../view";
import type { RainWindow } from "../windows";
import {
  addLayers,
  FLOOD_TAP_LAYERS,
  isAreaSource,
  LAYER,
  LEVELS,
  pickHit,
  setFloodData,
  SOURCE,
  syncFloodAreas,
  toArea,
  toFeatures,
  toLevelFeatures,
  WARNING,
} from "./map-layers";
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
const STATION_ZOOM = 12;
/** The panel covers the left on desktop and the bottom 45% on phones. */
function panelPadding(container: HTMLElement) {
  return container.clientWidth >= 768
    ? { left: 372, top: 16, right: 16, bottom: 16 }
    : { left: 8, top: 8, right: 8, bottom: window.innerHeight * 0.45 + 8 };
}

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const amount = (mm: number | null) =>
  mm === null ? "sem dados" : `${NUMBER.format(mm)} mm`;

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

/** MapLibre adds the source to its events, but not to the error's type. */
const sourceOf = (event: object) => (event as { sourceId?: string }).sourceId;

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
  /** Whether to show the estimated flood areas. */
  areas: boolean;
  /** A new number loads their images again. */
  areasAttempt: number;
  onAreasFailed: (failed: boolean) => void;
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
  areas,
  areasAttempt,
  onAreasFailed,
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
          'Chuva e rios: <a href="https://cth.daee.sp.gov.br/sibh/" target="_blank" rel="noreferrer">SIBH / SP Águas</a> | Alagamentos: <a href="https://www.cgesp.org/" target="_blank" rel="noreferrer">CGE</a>, em ruas do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> | Áreas estimadas: <a href="https://geosampa.prefeitura.sp.gov.br/" target="_blank" rel="noreferrer">GeoSampa</a>',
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
    map.on("error", (e) => {
      // Once a style is in, errors are single tiles: nothing to replace.
      if (styled.current || isAreaSource(sourceOf(e))) return;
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
      const hit = pickHit(map, point);
      if (hit?.kind === "flood") latest.current.onSelectFlood(hit.id);
      else if (hit) latest.current.onSelect(hit.id);
    });
    for (const layer of [LAYER, LEVELS, ...FLOOD_TAP_LAYERS]) {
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
    if (ready && mapRef.current) setFloodData(mapRef.current, floodFeatures);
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

  // The images depend on the view, and a new style starts without them.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !areas) return;
    const drawn = new Set<string>();
    const failed = new Set<string>();
    const sync = () => {
      syncFloodAreas(map, styleScheme.current, true, drawn);
      for (const ids of [drawn, failed])
        for (const id of ids) if (!map.getSource(id)) ids.delete(id);
      onAreasFailed(failed.size > 0);
    };
    const subscriptions = [
      map.on("moveend", sync),
      map.on("style.load", () => {
        drawn.clear();
        failed.clear();
        sync();
      }),
      map.on("sourcedata", ({ sourceId, sourceDataType }) => {
        if (sourceDataType !== "idle" || !isAreaSource(sourceId)) return;
        drawn.add(sourceId);
        // This runs while MapLibre draws; change layers after that.
        map.once("render", sync);
      }),
      map.on("error", (e) => {
        const id = sourceOf(e);
        if (!id || !isAreaSource(id)) return;
        failed.add(id);
        onAreasFailed(true);
      }),
    ];
    sync();
    return () => {
      for (const subscription of subscriptions) subscription.unsubscribe();
      onAreasFailed(false);
      // Unmounting removes the map first, images and all.
      if (mapRef.current === map)
        syncFloodAreas(map, styleScheme.current, false, drawn);
    };
  }, [ready, areas, areasAttempt, onAreasFailed]);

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
          O mapa de fundo não carregou. As estações
          {floodFeatures.features.length > 0 && " e os alagamentos"} continuam
          visíveis.
        </MapNotice>
      )}
    </>
  );
}
