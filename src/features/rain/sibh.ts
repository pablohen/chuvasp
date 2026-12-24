import { z } from "zod";
import { CITIES, isNearCity } from "../area/cities";
import { DAILY_GAP, type RainWindow } from "./windows";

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
  /** The last 1 or 6 hours hold an impossible total. */
  spiked: boolean;
  /** SIBH stamps its readings `INMET_EARLY_HOURS` early; `lastAt` is right. */
  early?: true;
};

const HOUR_MS = 3600_000;
/**
 * SIBH stamps INMET's readings, which are in Brasília time, as if they were
 * UTC. So the last hour's are missing from its 1-hour window, and are the only
 * ones of INMET that the 4-hour window has.
 */
export const INMET_EARLY_HOURS = 3;

export const rainUrl = (hours: number) =>
  `https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=${hours}`;

/** Totals above these are a broken gauge, not rain. */
const MAX_MM: Record<RainWindow, number> = { 1: 200, 6: 400, 24: 700 };

const ResponseSchema = z.object({ measurements: z.array(z.unknown()) });

const coordinate = z
  .union([z.string().min(1), z.number()])
  .pipe(z.coerce.number());
/** The fields of a SIBH station that both rain and levels use. */
export const StationSchema = z.object({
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

/** One window's stations in the state, by id. Throws on a strange response. */
export function readWindow<T extends RawStation>(
  raw: unknown,
  hours: number,
  schema: z.ZodType<T>,
): Map<string, T> {
  const { measurements } = ResponseSchema.parse(raw);
  const stations = new Map<string, T>();
  let malformed = 0;
  for (const item of measurements) {
    const parsed = schema.safeParse(item);
    if (!parsed.success) malformed++;
    else if (CITIES.has(parsed.data.cod_ibge)) {
      const { cod_ibge, latitude: lat, longitude: lon } = parsed.data;
      if (isNearCity(cod_ibge, { lat, lon }))
        stations.set(parsed.data.station_prefix_id, parsed.data);
      else malformed++;
    }
  }
  // A few bad rows are noise; most of them mean the format changed.
  if (malformed > measurements.length / 2)
    throw new Error(
      `SIBH ${hours} h: ${malformed} of ${measurements.length} stations malformed`,
    );
  if (stations.size === 0)
    throw new Error(`SIBH ${hours} h: no stations in the state`);
  return stations;
}

function total(station: RawStation | undefined, hours: RainWindow) {
  if (!station) return null;
  // Once-a-day stations say nothing about the last hours.
  if (hours < 24 && station.measurement_gap >= DAILY_GAP) return null;
  if (station.value < 0) return null;
  return Math.round(station.value * 10) / 10;
}

/**
 * The state's rain stations from SIBH's three windows. The 24-hour list
 * decides which stations exist; one absent from a shorter window was silent.
 * Throws when a response isn't what we expect, so callers never mistake a
 * broken source for a dry day.
 */
export function parseRain(raw: Record<RainWindow, unknown>): StationReading[] {
  const h1 = readWindow(raw[1], 1, StationSchema);
  const h6 = readWindow(raw[6], 6, StationSchema);
  const h24 = readWindow(raw[24], 24, StationSchema);
  return [...h24.values()].map((s) => {
    const id = s.station_prefix_id;
    // An impossible total also spoils the longer windows, which contain it.
    const daily = s.measurement_gap >= DAILY_GAP;
    const broken1 = !daily && (h1.get(id)?.value ?? 0) > MAX_MM[1];
    const broken6 = broken1 || (!daily && (h6.get(id)?.value ?? 0) > MAX_MM[6]);
    const broken24 = broken6 || s.value > MAX_MM[24];
    const dates = [s, h6.get(id), h1.get(id)].flatMap((w) =>
      w ? [Date.parse(w.max_date)] : [],
    );
    return {
      id,
      name: s.station_name.trim(),
      owner: s.station_owner,
      city: CITIES.get(s.cod_ibge)?.name ?? "",
      lat: s.latitude,
      lon: s.longitude,
      gap: s.measurement_gap,
      lastAt: new Date(Math.max(...dates)),
      h1: broken1 ? null : total(h1.get(id), 1),
      h6: broken6 ? null : total(h6.get(id), 6),
      h24: broken24 ? null : total(s, 24),
      spiked: broken6,
    };
  });
}

/**
 * The stations with INMET's taken from `late`, whose windows are
 * `INMET_EARLY_HOURS` longer, and moved to their real time. Changes nothing
 * once SIBH stamps them correctly: then the newest is under 2.5 hours old.
 */
export function correctInmet(
  stations: StationReading[],
  late: StationReading[],
  now: Date,
): StationReading[] {
  const inmet = late.filter((s) => s.owner === "INMET");
  const newest = Math.max(...inmet.map((s) => s.lastAt.getTime()));
  const age = now.getTime() - newest;
  if (age < (INMET_EARLY_HOURS - 0.5) * HOUR_MS) return stations;
  return [
    ...stations.filter((s) => s.owner !== "INMET"),
    ...inmet.map((s) => ({
      ...s,
      lastAt: new Date(s.lastAt.getTime() + INMET_EARLY_HOURS * HOUR_MS),
      early: true as const,
    })),
  ];
}
