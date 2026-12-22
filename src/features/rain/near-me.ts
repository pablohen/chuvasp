import type { Station } from "./schemas";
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
const MAX_KM = 30;
const PERMISSION_DENIED = 1;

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
  if (first.km > MAX_KM)
    return message("Você parece estar fora da Grande São Paulo.");
  return { kind: "ok", at: position, stations: closest };
}
