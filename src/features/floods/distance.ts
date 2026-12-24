import type { Flood } from "../rain/schemas";
import { distanceKm, kmToLine } from "../rain/view";

/**
 * How far a flood is, or null without a place. Somewhere along a street, it
 * may be further than the street's nearest point, never closer.
 */
export function floodKm({ place }: Flood, at: { lat: number; lon: number }) {
  if (place.precision === "none") return null;
  if (place.precision === "intersection")
    return distanceKm(at, { lon: place.at[0], lat: place.at[1] });
  const km = Math.min(...place.lines.map((line) => kmToLine(at, line)));
  return Number.isFinite(km) ? km : null;
}
