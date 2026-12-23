import { z } from "zod";
import { METRO_CITIES } from "~/features/rain/metro";
import type { LevelStation } from "~/features/rain/schemas";
import { readWindow, StationSchema } from "~/features/rain/sibh";
import { distanceKm } from "~/features/rain/view";
import { levelTrend } from "./trend";

export type LevelWindow = 1 | 3 | 24;
export type LevelReading = Omit<LevelStation, "lastAt"> & { lastAt: Date };

export const levelUrl = (hours: LevelWindow) =>
  `https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=1&hours=${hours}`;

const LevelSchema = StationSchema.extend({
  /** How many readings `value` averages; SIBH sends it as a string. */
  qtd: z
    .union([z.string().min(1), z.number()])
    .pipe(z.coerce.number<string | number>().int().positive()),
  min_value: z.number(),
  max_value: z.number(),
});
type RawLevel = z.infer<typeof LevelSchema>;

/** Values here are centimetres above sea level; others, a local reference. */
const isAboveSea = (value: number) => value >= 50_000 && value <= 100_000;

/**
 * Paiva Castro and Águas Claras send metres above sea level (744.78), so a
 * 1 m rise would pass for a steady level.
 */
const IN_METRES = new Set(["33578", "33580"]);

const SAME_SENSOR_KM = 1;
/** SIBH's averages carry floating-point noise. */
const same = (a: number, b: number) => Math.abs(a - b) < 0.001;

const isSameSensor = (a: RawLevel, b: RawLevel) =>
  same(a.value, b.value) &&
  same(a.min_value, b.min_value) &&
  same(a.max_value, b.max_value) &&
  distanceKm(
    { lat: a.latitude, lon: a.longitude },
    { lat: b.latitude, lon: b.longitude },
  ) <= SAME_SENSOR_KM;

/** Some sensors are listed under two owners; the lowest id stays. */
function mergeDuplicates(stations: Iterable<RawLevel>): RawLevel[] {
  const kept: RawLevel[] = [];
  const byId = [...stations].sort(
    (a, b) => Number(a.station_prefix_id) - Number(b.station_prefix_id),
  );
  for (const s of byId)
    if (!kept.some((other) => isSameSensor(other, s))) kept.push(s);
  return kept;
}

/**
 * Metro-area level stations from SIBH's three windows. As with rain, the
 * 24-hour list decides which stations exist, and a strange response throws.
 */
export function parseLevels(raw: Record<LevelWindow, unknown>): LevelReading[] {
  const h1 = readWindow(raw[1], 1, LevelSchema);
  const h3 = readWindow(raw[3], 3, LevelSchema);
  const h24 = readWindow(raw[24], 24, LevelSchema);
  return mergeDuplicates(h24.values()).map((s) => {
    const id = s.station_prefix_id;
    const windows = [s, h3.get(id), h1.get(id)];
    const { trend, deltaCm } = IN_METRES.has(id)
      ? { trend: null, deltaCm: null }
      : levelTrend(h1.get(id), h3.get(id));
    return {
      id,
      name: s.station_name.trim(),
      owner: s.station_owner,
      city: METRO_CITIES.get(s.cod_ibge) ?? "",
      lat: s.latitude,
      lon: s.longitude,
      gap: s.measurement_gap,
      lastAt: new Date(
        Math.max(...windows.flatMap((w) => (w ? Date.parse(w.max_date) : []))),
      ),
      trend,
      changeCm: isAboveSea(s.value) ? deltaCm : null,
    };
  });
}
