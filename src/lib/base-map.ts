import "maplibre-gl/dist/maplibre-gl.css";
import {
  Map as MapLibreMap,
  type MapOptions,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { autoHideAttribution } from "./map-attribution";

// MapLibre resolves its worker relative to its own module URL, which breaks
// once Vite rebundles it; point it at the published worker instead.
setWorkerUrl(workerUrl);

type Scheme = "light" | "dark";

/** OpenFreeMap's styles, free and keyless. */
const STYLE_URL: Record<Scheme, string> = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
/** Stands in when OpenFreeMap can't be reached: our marks still show. */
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

/** A map on OpenFreeMap's style, or a plain one if that fails. Browser-only. */
export function createBaseMap({
  scheme: initial,
  credits,
  onStyle,
  onPlain,
  ...options
}: Pick<MapOptions, "container" | "bounds" | "fitBoundsOptions"> & {
  scheme: Scheme;
  /** HTML, beside the basemap's own. */
  credits: string;
  /** A style has loaded without our layers: add them. */
  onStyle: (map: MapLibreMap, scheme: Scheme) => void;
  /** Whether the plain style is standing in. */
  onPlain: (plain: boolean) => void;
}) {
  let scheme = initial;
  /** Whether the current style has loaded. */
  let styled = false;
  const map = new MapLibreMap({
    ...options,
    style: STYLE_URL[scheme],
    attributionControl: { compact: true, customAttribution: credits },
    locale: {
      "NavigationControl.ZoomIn": "Aproximar",
      "NavigationControl.ZoomOut": "Afastar",
      "Popup.Close": "Fechar",
    },
  });
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");

  let cancelAutoHide = () => {};
  map.on("load", () => {
    cancelAutoHide = autoHideAttribution(map.getContainer());
  });
  map.on("error", (event) => {
    // Once a style is in, errors are single tiles or images: nothing to
    // replace. While one loads, those of the style before it name their source.
    if (styled || "sourceId" in event) return;
    styled = true;
    onPlain(true);
    // The style that failed can't be compared with: MapLibre would warn.
    map.setStyle(plainStyle(scheme), { diff: false });
  });
  // Not "load", which waits for every basemap tile.
  map.on("style.load", () => {
    styled = true;
    onStyle(map, scheme);
  });
  return {
    map,
    /** Swaps the basemap. Call it only after the first `onStyle`. */
    setScheme(next: Scheme) {
      if (next === scheme) return;
      scheme = next;
      // Until it loads, an error means falling back to the plain style.
      styled = false;
      onPlain(false);
      // A diff wouldn't fire "style.load", which adds our layers again.
      map.setStyle(STYLE_URL[scheme], { diff: false });
    },
    remove() {
      cancelAutoHide();
      map.remove();
    },
  };
}
