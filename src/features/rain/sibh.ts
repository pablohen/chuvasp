import { z } from "zod";
import { METRO_CITIES } from "./metro";

/** Accumulation windows, in hours. */
export type RainWindow = 1 | 6 | 24;

export type StationReading = {
  /** SIBH's station_prefix_id. */
  id: string;
  name: string;
  owner: string;
  city: string;
  lat: number;
  lon: number;
  /** Minutes between readings. */
  gap: number;
  lastAt: Date;
  /** Millimetres over the window; null when the station sent nothing. */
  h1: number | null;
  h6: number | null;
  h24: number | null;
};

export const rainUrl = (hours: RainWindow) =>
  `https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=${hours}`;

/** Totals above these are a broken gauge, not rain. */
const MAX_MM: Record<RainWindow, number> = { 1: 200, 6: 400, 24: 700 };
/** Stations that report once a day say nothing about the last hours. */
export const DAILY_GAP = 1440;

const ResponseSchema = z.object({ measurements: z.array(z.unknown()) });

const coordinate = z
  .union([z.string().min(1), z.number()])
  .pipe(z.coerce.number());
const StationSchema = z.object({
  station_prefix_id: z.coerce.string().min(1),
  station_name: z.string(),
  station_owner: z.string(),
  cod_ibge: z.coerce.string(),
  latitude: coordinate,
  longitude: coordinate,
  measurement_gap: z.number().positive(),
  value: z.number(),
  max_date: z.iso.datetime(),
});
type RawStation = z.infer<typeof StationSchema>;

function readWindow(raw: unknown, hours: RainWindow): Map<string, RawStation> {
  const { measurements } = ResponseSchema.parse(raw);
  const stations = new Map<string, RawStation>();
  let malformed = 0;
  for (const item of measurements) {
    const parsed = StationSchema.safeParse(item);
    if (!parsed.success) malformed++;
    else if (METRO_CITIES.has(parsed.data.cod_ibge))
      stations.set(parsed.data.station_prefix_id, parsed.data);
  }
  // A few bad rows are noise; most of them mean the format changed.
  if (malformed > measurements.length / 2)
    throw new Error(
      `SIBH ${hours} h: ${malformed} of ${measurements.length} stations malformed`,
    );
  return stations;
}

function total(station: RawStation | undefined, hours: RainWindow) {
  if (!station) return null;
  if (hours < 24 && station.measurement_gap >= DAILY_GAP) return null;
  if (station.value < 0 || station.value > MAX_MM[hours]) return null;
  return Math.round(station.value * 10) / 10;
}

/**
 * Metro-area rain stations from SIBH's three windows. The 24-hour list
 * decides which stations exist; one absent from a shorter window was silent.
 * Throws when a response isn't what we expect, so callers never mistake a
 * broken source for a dry day.
 */
export function parseRain(raw: Record<RainWindow, unknown>): StationReading[] {
  const h1 = readWindow(raw[1], 1);
  const h6 = readWindow(raw[6], 6);
  const h24 = readWindow(raw[24], 24);
  if (h24.size === 0) throw new Error("SIBH: no metro stations");
  return [...h24.values()].map((s) => {
    const id = s.station_prefix_id;
    const dates = [s, h6.get(id), h1.get(id)].flatMap((w) =>
      w ? [Date.parse(w.max_date)] : [],
    );
    return {
      id,
      name: s.station_name.trim(),
      owner: s.station_owner,
      city: METRO_CITIES.get(s.cod_ibge) ?? "",
      lat: s.latitude,
      lon: s.longitude,
      gap: s.measurement_gap,
      lastAt: new Date(Math.max(...dates)),
      h1: total(h1.get(id), 1),
      h6: total(h6.get(id), 6),
      h24: total(s, 24),
    };
  });
}
