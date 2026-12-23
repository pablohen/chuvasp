import type {
  Feature,
  FeatureCollection,
  MultiLineString,
  Point,
} from "geojson";
import type { Flood } from "~/features/rain/schemas";
import { floodPhase } from "../active";
import { FLOOD_ICONS, type FloodIcon, floodIconOf } from "../icons";
import { dayOf } from "../text";

export type FloodGroups = Record<"active" | "unknown" | "ended", Flood[]>;

/**
 * The floods to show, latest first and impassable before passable. Yesterday's
 * go once they aren't active, as on the server: the response may be from
 * before midnight.
 */
export function groupFloods(items: Flood[], nowMs: number): FloodGroups {
  const today = dayOf(nowMs);
  const groups: FloodGroups = { active: [], unknown: [], ended: [] };
  for (const f of items) {
    const phase = floodPhase(f, nowMs);
    if (phase === "active" || f.day === today) groups[phase].push(f);
  }
  const start = (f: Flood) => Date.parse(f.startsAt);
  groups.active.sort(
    (a, b) => Number(a.passable) - Number(b.passable) || start(b) - start(a),
  );
  groups.unknown.sort((a, b) => start(b) - start(a));
  groups.ended.sort(
    (a, b) => Date.parse(b.endsAt ?? "") - Date.parse(a.endsAt ?? ""),
  );
  return groups;
}

type Props = { id: string; icon: FloodIcon; order: number; chosen: boolean };
type FloodFeature = Feature<Point | MultiLineString, Props>;

/** The map's marks: a point, or a street's lines. */
export function toFloodFeatures(
  floods: Flood[],
  chosenId: string | undefined,
  nowMs: number,
): FeatureCollection<Point | MultiLineString, Props> {
  return {
    type: "FeatureCollection",
    features: floods.flatMap((f): FloodFeature[] => {
      if (f.place.precision === "none") return [];
      const icon = floodIconOf(f, nowMs);
      const chosen = f.id === chosenId;
      return [
        {
          type: "Feature",
          geometry:
            f.place.precision === "street"
              ? { type: "MultiLineString", coordinates: f.place.lines }
              : { type: "Point", coordinates: f.place.at },
          properties: {
            id: f.id,
            icon,
            // Urgency first: the chosen one only goes above its equals.
            order: 2 * FLOOD_ICONS.indexOf(icon) + Number(chosen),
            chosen,
          },
        },
      ];
    }),
  };
}

export function floodBounds({
  place,
}: Flood): [west: number, south: number, east: number, north: number] | null {
  if (place.precision === "none") return null;
  const points = place.precision === "street" ? place.lines.flat() : [place.at];
  if (points.length === 0) return null;
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
}
