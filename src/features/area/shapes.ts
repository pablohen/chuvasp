import { kmToLine } from "../rain/view";
import { CITIES } from "./cities";

/** Each city's outer borders by IBGE code, longitude first. */
export type CityShapes = Record<string, [number, number][][]>;

/** A stalled download must end, or it could never be tried again. */
const TIMEOUT_MS = 30_000;

let loading: Promise<CityShapes> | undefined;

/**
 * The borders, about 50 KB compressed, so they load only when needed. A failed
 * load is tried again on the next call.
 */
export function loadCityShapes(): Promise<CityShapes> {
  // Not an import(): browsers may remember a failed one until a reload.
  loading ??= fetch("/city-shapes.json", {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json() as Promise<CityShapes>;
  });
  loading.catch(() => {
    loading = undefined;
  });
  return loading;
}

/** Ray casting. */
function isInside(
  ring: [number, number][],
  { lat, lon }: { lat: number; lon: number },
): boolean {
  let inside = false;
  let [x0, y0] = ring.at(-1) as [number, number];
  for (const [x, y] of ring) {
    if (y > lat !== y0 > lat && lon < ((x0 - x) * (lat - y)) / (y0 - y) + x)
      inside = !inside;
    [x0, y0] = [x, y];
  }
  return inside;
}

/**
 * The cities within `km` of a point, closest first: 0 for the one around it.
 * None outside the state.
 */
export function citiesNear(
  shapes: CityShapes,
  at: { lat: number; lon: number },
  km: number,
): string[] {
  const margin = km / 100; // In degrees, or a little more.
  const found: { code: string; km: number }[] = [];
  for (const { code, bounds } of CITIES.values()) {
    const [west, south, east, north] = bounds;
    if (
      at.lon < west - margin ||
      at.lon > east + margin ||
      at.lat < south - margin ||
      at.lat > north + margin
    )
      continue;
    const rings = shapes[code] ?? [];
    const away = rings.some((ring) => isInside(ring, at))
      ? 0
      : Math.min(...rings.map((ring) => kmToLine(at, ring)));
    if (away <= km) found.push({ code, km: away });
  }
  return found.sort((a, b) => a.km - b.km).map((city) => city.code);
}
