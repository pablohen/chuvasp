import { floodPhase } from "~/features/floods/active";
import type { Flood, Station } from "./schemas";
import outline from "./metro-outline.json";
import { distanceKm, nearest } from "./view";

/** What the browser's geolocation gave: a position, or its error code. */
export type Position = { lat: number; lon: number } | { errorCode: 1 | 2 | 3 };

export type NearMeResult =
  | {
      kind: "ok";
      at: { lat: number; lon: number };
      stations: { station: Station; km: number }[];
      /** Active ones first, and never the ended: neither pushes one out. */
      floods: { flood: Flood; km: number }[];
      /** How many more have a place, but didn't fit. */
      more: { active: number; unknown: number };
      /** How many more can't be measured, having no place on the map. */
      unplaced: number;
    }
  | { kind: "message"; text: string };

const LIMIT = 5;
/** Beside a station counts as inside: the outline is simplified. */
const BORDER_KM = 2;
const PERMISSION_DENIED = 1;

/**
 * Whether a point is inside the 39 municipalities' outline (IBGE's
 * "intermediaria" mesh, merged and rounded to 3 decimals): ray casting.
 */
function inMetro({ lat, lon }: { lat: number; lon: number }): boolean {
  let inside = false;
  let [x0, y0] = outline.at(-1) as [number, number];
  for (const [x, y] of outline as [number, number][]) {
    if (y > lat !== y0 > lat && lon < ((x0 - x) * (lat - y)) / (y0 - y) + x)
      inside = !inside;
    [x0, y0] = [x, y];
  }
  return inside;
}

/**
 * How far a flood is, or null without a place. Somewhere along a street, it
 * may be further than the street's nearest point, never closer.
 */
function floodKm({ place }: Flood, at: { lat: number; lon: number }) {
  if (place.precision === "none") return null;
  if (place.precision === "intersection")
    return distanceKm(at, { lon: place.at[0], lat: place.at[1] });
  // Degrees of longitude are shorter: scaled, the plane is flat enough here.
  const scale = Math.cos((at.lat * Math.PI) / 180);
  let km = Number.POSITIVE_INFINITY;
  for (const line of place.lines)
    line.forEach(([lon, lat], i) => {
      const [lon0, lat0] = line[i - 1] ?? [lon, lat];
      const [dx, dy] = [(lon - lon0) * scale, lat - lat0];
      const along =
        ((at.lon - lon0) * scale * dx + (at.lat - lat0) * dy) /
        (dx * dx + dy * dy || 1);
      const t = Math.min(1, Math.max(0, along));
      const point = {
        lon: lon0 + t * (lon - lon0),
        lat: lat0 + t * (lat - lat0),
      };
      km = Math.min(km, distanceKm(at, point));
    });
  return Number.isFinite(km) ? km : null;
}

/** Runs in the browser only: the visitor's position is never sent anywhere. */
export function resolveNearMe(
  position: Position,
  stations: Station[],
  floods: Flood[] = [],
  nowMs = Date.now(),
): NearMeResult {
  const message = (text: string) => ({ kind: "message", text }) as const;
  if ("errorCode" in position)
    return message(
      position.errorCode === PERMISSION_DENIED
        ? "Localização não autorizada. O mapa continua como estava."
        : "Não foi possível obter sua localização. Tente de novo.",
    );
  const closest = nearest(stations, position, LIMIT);
  const first = closest[0];
  if (!first) return message("Os dados ainda não carregaram.");
  if (!inMetro(position) && first.km > BORDER_KM)
    return message("Você parece estar fora da Grande São Paulo.");
  const open = floods.filter((f) => floodPhase(f, nowMs) !== "ended");
  const measured = open.flatMap((flood) => {
    const km = floodKm(flood, position);
    return km === null ? [] : [{ flood, km }];
  });
  const isUnknown = ({ flood }: { flood: Flood }) =>
    floodPhase(flood, nowMs) === "unknown";
  measured.sort(
    (a, b) => Number(isUnknown(a)) - Number(isUnknown(b)) || a.km - b.km,
  );
  const cut = measured.slice(LIMIT);
  const unknown = cut.filter(isUnknown).length;
  return {
    kind: "ok",
    at: position,
    stations: closest,
    floods: measured.slice(0, LIMIT),
    more: { active: cut.length - unknown, unknown },
    unplaced: open.length - measured.length,
  };
}
