import { Alert, useComputedColorScheme } from "@mantine/core";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  addFloodLayers,
  FLOOD_TAP_LAYERS,
  pickHit,
  setFloodData,
} from "~/features/rain/components/map-layers";
import type { Flood } from "~/features/rain/schemas";
import { createBaseMap } from "~/lib/base-map";
import { floodBounds, toFloodFeatures } from "./floods";

const CREDITS =
  'Alagamentos: <a href="https://www.cgesp.org/" target="_blank" rel="noreferrer">CGE</a>, em ruas do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
/** Clear of the zoom buttons and the scale. */
const PADDING = { top: 24, right: 56, bottom: 48, left: 24 };
/** Close enough to read the names of the streets. */
const FLOOD_ZOOM = 15;

type Bounds = [west: number, south: number, east: number, north: number];

/** Around every flood that has a place; undefined if none has. */
function boundsOf(floods: Flood[]): Bounds | undefined {
  const all = floods.flatMap((f) => {
    const bounds = floodBounds(f);
    return bounds ? [bounds] : [];
  });
  if (all.length === 0) return undefined;
  const side = (i: 0 | 1 | 2 | 3) => all.map((bounds) => bounds[i]);
  return [
    Math.min(...side(0)),
    Math.min(...side(1)),
    Math.max(...side(2)),
    Math.max(...side(3)),
  ];
}

/**
 * One day's floods. It starts around them and later moves only to a chosen
 * one. Browser-only: load it through React.lazy behind <ClientOnly>.
 */
export default function FloodMap({
  floods,
  nowMs,
  selected,
  onSelect,
}: {
  floods: Flood[];
  nowMs: number;
  selected: Flood | undefined;
  onSelect: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<ReturnType<typeof createBaseMap> | null>(null);
  const [ready, setReady] = useState(false);
  const [plain, setPlain] = useState(false);
  // Client-only component: read the scheme now, not after an effect.
  const scheme = useComputedColorScheme("light", {
    getInitialValueInEffect: false,
  });
  const features = useMemo(
    () => toFloodFeatures(floods, selected?.id, nowMs),
    [floods, selected?.id, nowMs],
  );
  const now = { features, floods, scheme, selected, onSelect };
  // The latest props, for handlers registered once.
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    if (!containerRef.current) return;
    const base = createBaseMap({
      container: containerRef.current,
      scheme: latest.current.scheme,
      bounds: boundsOf(latest.current.floods),
      fitBoundsOptions: { padding: PADDING, maxZoom: FLOOD_ZOOM },
      credits: CREDITS,
      onStyle: (map: MapLibreMap, styleScheme) => {
        addFloodLayers(map, styleScheme, latest.current.features);
        setReady(true);
      },
      onPlain: setPlain,
    });
    baseRef.current = base;
    const { map } = base;
    map.on("click", ({ point }) => {
      const hit = pickHit(map, point);
      if (hit) latest.current.onSelect(hit.id);
    });
    for (const layer of FLOOD_TAP_LAYERS) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }
    return () => {
      setReady(false);
      baseRef.current = null;
      base.remove();
    };
  }, []);

  useEffect(() => {
    if (ready) baseRef.current?.setScheme(scheme);
  }, [ready, scheme]);

  useEffect(() => {
    if (ready && baseRef.current) setFloodData(baseRef.current.map, features);
  }, [ready, features]);

  // Once per choice: refreshed floods must not move the map.
  const selectedId = selected?.id;
  useEffect(() => {
    const flood = latest.current.selected;
    const bounds = flood && floodBounds(flood);
    if (!ready || !selectedId || !bounds) return;
    baseRef.current?.map.fitBounds(bounds, {
      padding: PADDING,
      maxZoom: FLOOD_ZOOM,
      duration: 800,
    });
  }, [ready, selectedId]);

  return (
    <>
      <section
        ref={containerRef}
        style={{ position: "absolute", inset: 0 }}
        aria-label="Mapa dos alagamentos do dia"
      />
      {plain && (
        <Alert
          color="orange"
          variant="white"
          role="status"
          pos="absolute"
          p="xs"
          top={8}
          left={8}
          right={52}
          style={{ zIndex: 1 }}
        >
          O mapa de fundo não carregou. Os alagamentos continuam visíveis.
        </Alert>
      )}
    </>
  );
}
