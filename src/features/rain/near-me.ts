import { floodPhase } from "~/features/floods/active";
import type { Flood, Station } from "./schemas";
import { CITIES } from "../area/cities";
import type { Scope } from "../area/regions";
import { citiesNear, type CityShapes } from "../area/shapes";
import { distanceKm, kmToLine, nearest } from "./view";

/** What the browser's geolocation gave: a position, or its error code. */
export type Position = { lat: number; lon: number } | { errorCode: 1 | 2 | 3 };

export type NearMeResult =
  | {
      kind: "ok";
      at: { lat: number; lon: number };
      stations: { station: Station; km: number }[];
      /**
       * The visitor's city by IBGE code, then those whose border is close;
       * empty when the borders didn't load.
       */
      cities: string[];
      /** The city's region, or the state when it isn't known. */
      scope: Scope;
      /** Whether the nearest station is too far to tell the rain here. */
      far: boolean;
      /** Closest first, never the ended. */
      floods: { flood: Flood; km: number }[];
      /** How many more have a place, but didn't fit. */
      more: { active: number; unknown: number };
      /** How many more can't be measured, having no place on the map. */
      unplaced: number;
    }
  | { kind: "message"; text: string };

const LIMIT = 5;
/** This close to a border counts as inside: the borders are simplified. */
const BORDER_KM = 2;
const FAR_KM = 15;
const PERMISSION_DENIED = 1;

/**
 * How far a flood is, or null without a place. Somewhere along a street, it
 * may be further than the street's nearest point, never closer.
 */
function floodKm({ place }: Flood, at: { lat: number; lon: number }) {
  if (place.precision === "none") return null;
  if (place.precision === "intersection")
    return distanceKm(at, { lon: place.at[0], lat: place.at[1] });
  const km = Math.min(...place.lines.map((line) => kmToLine(at, line)));
  return Number.isFinite(km) ? km : null;
}

/**
 * Runs in the browser only: the visitor's position is never sent anywhere.
 * Without the borders, it can't tell where the visitor is.
 */
export function resolveNearMe(
  position: Position,
  stations: Station[],
  shapes: CityShapes | null,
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
  const cities = shapes ? citiesNear(shapes, position, BORDER_KM) : [];
  if (shapes && cities.length === 0 && first.km > BORDER_KM)
    return message("Você parece estar fora do estado de São Paulo.");
  const open = floods.filter((f) => floodPhase(f, nowMs) !== "ended");
  const measured = open.flatMap((flood) => {
    const km = floodKm(flood, position);
    return km === null ? [] : [{ flood, km }];
  });
  // By distance alone: one with no known end may be on the visitor's street.
  measured.sort((a, b) => a.km - b.km);
  const cut = measured.slice(LIMIT);
  const unknown = cut.filter(
    ({ flood }) => floodPhase(flood, nowMs) === "unknown",
  ).length;
  return {
    kind: "ok",
    at: position,
    cities,
    scope: CITIES.get(cities[0] ?? "")?.region ?? "state",
    far: first.km > FAR_KM,
    stations: closest,
    floods: measured.slice(0, LIMIT),
    more: { active: cut.length - unknown, unknown },
    unplaced: open.length - measured.length,
  };
}
