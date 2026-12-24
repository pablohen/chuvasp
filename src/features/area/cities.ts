import cities from "./cities.json";
import type { RegionSlug, Scope } from "./regions";

export type Bounds = [west: number, south: number, east: number, north: number];
export type City = {
  /** IBGE's. */
  code: string;
  name: string;
  region: RegionSlug;
  bounds: Bounds;
};

type Row = [string, string, RegionSlug, number, number, number, number];

/** The state's 645 cities by code, from `scripts/build-cities.ts`. */
export const CITIES: ReadonlyMap<string, City> = new Map(
  (cities as Row[]).map(([code, name, region, ...bounds]) => [
    code,
    { code, name, region, bounds },
  ]),
);

// No two cities of the state share a name: the script checks it.
const BY_NAME = new Map([...CITIES.values()].map((c) => [c.name, c]));

export const cityNamed = (name: string): City | undefined => BY_NAME.get(name);

/** Whether a city is one of the metro area's 39. */
export const isMetro = (code: string): boolean =>
  CITIES.get(code)?.region === "grande-sao-paulo";

/**
 * About 16 km. Dams beside a border can stand a little outside the city they
 * name; with less, right positions would be lost.
 */
const MARGIN_DEG = 0.15;

/** Whether a station that names this city can really be there. */
export function isNearCity(
  code: string,
  at: { lat: number; lon: number },
): boolean {
  const city = CITIES.get(code);
  if (!city) return false;
  const [west, south, east, north] = city.bounds;
  return (
    at.lon >= west - MARGIN_DEG &&
    at.lon <= east + MARGIN_DEG &&
    at.lat >= south - MARGIN_DEG &&
    at.lat <= north + MARGIN_DEG
  );
}

/** The box around a region, or the state. */
export function scopeBounds(scope: Scope): Bounds {
  const boxes = [...CITIES.values()]
    .filter((c) => scope === "state" || c.region === scope)
    .map((c) => c.bounds);
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}
