import { useComputedColorScheme } from "@mantine/core";
import type { FeatureCollection } from "geojson";
import {
  type GeoJSONSource,
  type Map as MapLibreMap,
  Marker,
  Popup,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Bounds } from "~/features/area/cities";
import type { CityShapes } from "~/features/area/shapes";
import { shortMoment } from "~/lib/dates";
import { createBaseMap } from "~/lib/base-map";
import { toFloodFeatures } from "~/features/floods/components/floods";
import { NO_RISK_JUDGEMENT, trendText } from "~/features/levels/text";
import type { Flood, LevelStation, Station, Warning } from "../schemas";
import { shortName } from "../view";
import type { RainWindow } from "../windows";
import {
  addLayers,
  controlFloodAreas,
  FLOOD_TAP_LAYERS,
  LAYER,
  LEVELS,
  pickHit,
  setFloodData,
  SOURCE,
  toArea,
  toFeatures,
  toLevelFeatures,
  WARNING,
} from "./map-layers";
import { MapNotice } from "./MapNotice";

const CREDITS =
  'Chuva e rios: <a href="https://cth.daee.sp.gov.br/sibh/" target="_blank" rel="noreferrer">SIBH / SP Águas</a> | Alagamentos: <a href="https://www.cgesp.org/" target="_blank" rel="noreferrer">CGE</a>, em ruas do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> | Áreas estimadas: <a href="https://geosampa.prefeitura.sp.gov.br/" target="_blank" rel="noreferrer">GeoSampa</a>';
const STATION_ZOOM = 12;
/** Wide enough to show a station more than 15 km away. */
const FAR_ZOOM = 9;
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

type MapProps = {
  /** What it opens on; later changes do nothing. */
  initialBounds: Bounds;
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
  /** The cities' borders, once loaded. */
  shapes: CityShapes | null;
  /** Whether to show the estimated flood areas. */
  areas: boolean;
  /** A new number loads their images again. */
  areasAttempt: number;
  onAreasFailed: (failed: boolean) => void;
  /** An area to show; `nonce` changes on every request. */
  focus: {
    bounds: Bounds;
    nonce: number;
    maxZoom?: number;
  } | null;
  /**
   * The visitor's position; `nonce` changes on every request. `far` is from
   * `NearMeResult`.
   */
  visitor: { lat: number; lon: number; nonce: number; far: boolean } | null;
};

/** Rain map. Browser-only: load it through React.lazy behind <ClientOnly>. */
export default function RainMap({
  initialBounds,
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
  shapes,
  areas,
  areasAttempt,
  onAreasFailed,
  focus,
  visitor,
}: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<ReturnType<typeof createBaseMap> | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const popupBody = useRef<HTMLElement | null>(null);
  const [ready, setReady] = useState(false);
  const [plain, setPlain] = useState(false);
  // Client-only component: read the scheme now, not after an effect.
  const scheme = useComputedColorScheme("light", {
    getInitialValueInEffect: false,
  });
  const features = useMemo(
    () => toFeatures(stations, rainWindow),
    [stations, rainWindow],
  );
  const levelFeatures = useMemo(() => toLevelFeatures(levels), [levels]);
  const area = useMemo(() => toArea(warning, shapes), [warning, shapes]);
  const floodFeatures = useMemo(
    () => toFloodFeatures(floods, selectedFlood, nowMs),
    [floods, selectedFlood, nowMs],
  );
  const now = {
    initialBounds,
    features,
    levelFeatures,
    area,
    floodFeatures,
    onSelect,
    onSelectFlood,
    selected,
    scheme,
  };
  // The latest props, for handlers registered once.
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    if (!containerRef.current) return;
    const base = createBaseMap({
      container: containerRef.current,
      scheme: latest.current.scheme,
      bounds: latest.current.initialBounds,
      fitBoundsOptions: { padding: panelPadding(containerRef.current) },
      credits: CREDITS,
      onStyle: (styled, styleScheme) => {
        addLayers(styled, styleScheme, latest.current);
        setReady(true);
      },
      onPlain: setPlain,
    });
    const { map } = base;
    baseRef.current = base;
    mapRef.current = map;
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
      setReady(false);
      popupRef.current = null;
      baseRef.current = null;
      mapRef.current = null;
      base.remove();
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

  useEffect(() => {
    if (ready) baseRef.current?.setScheme(scheme);
  }, [ready, scheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !areas) return;
    const stop = controlFloodAreas(map, {
      scheme: () => latest.current.scheme,
      onFailed: onAreasFailed,
    });
    // Unmounting removes the map first.
    return () => stop(mapRef.current !== map);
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
      zoom: visitor.far ? FAR_ZOOM : STATION_ZOOM,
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
