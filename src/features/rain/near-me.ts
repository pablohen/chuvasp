import type { Station } from "./schemas";
import outline from "./metro-outline.json";
import { nearest } from "./view";

/** What the browser's geolocation gave: a position, or its error code. */
export type Position = { lat: number; lon: number } | { errorCode: 1 | 2 | 3 };

export type NearMeResult =
  | {
      kind: "ok";
      at: { lat: number; lon: number };
      stations: { station: Station; km: number }[];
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

/** Runs in the browser only: the visitor's position is never sent anywhere. */
export function resolveNearMe(
  position: Position,
  stations: Station[],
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
  return { kind: "ok", at: position, stations: closest };
}
