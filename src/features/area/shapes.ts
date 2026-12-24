import { CITIES } from "./cities";

/** Each city's outer borders by IBGE code, longitude first. */
export type CityShapes = Record<string, [number, number][][]>;

let loading: Promise<CityShapes> | undefined;

/**
 * The borders, about 50 KB compressed, so they load only when needed. A failed
 * load is tried again on the next call.
 */
export function loadCityShapes(): Promise<CityShapes> {
  loading ??= import("./city-shapes.json").then(
    (module) => module.default as unknown as CityShapes,
  );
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

/** The city around a point; null outside the state. */
export function cityAt(
  shapes: CityShapes,
  at: { lat: number; lon: number },
): string | null {
  for (const { code, bounds } of CITIES.values()) {
    const [west, south, east, north] = bounds;
    if (at.lon < west || at.lon > east || at.lat < south || at.lat > north)
      continue;
    if (shapes[code]?.some((ring) => isInside(ring, at))) return code;
  }
  return null;
}
