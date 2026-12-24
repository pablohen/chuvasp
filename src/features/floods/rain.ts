import { z } from "zod";
import type { Flood } from "../rain/schemas";
import { HOUR_MS } from "./days";
import { floodKm } from "./distance";

/** The rain around the time a flood began, at the gauge that speaks for it. */
export type FloodRain = {
  /** The gauge's name. */
  station: string;
  km: number;
  from: string;
  to: string;
  mm: number;
};
export type Gauge = {
  id: string;
  name: string;
  owner: string;
  lat: number;
  lon: number;
};
export type Reading = { at: number; mm: number };

export const RAIN_BEFORE_MS = 2 * HOUR_MS;
/** CGE's time looks like a report's: much of the rain may fall after it. */
export const RAIN_AFTER_MS = HOUR_MS;

/** CEMADEN's gauges often read far under their neighbours; INMET's too. */
const OWNERS = new Set(["SAISP", "SP ÁGUAS", "SABESP"]);
const MAX_KM = 3;
const MAX_GAUGES = 3;
/** More than this in one reading is a broken gauge. */
const MAX_READING_MM = 200;
/** A gauge under this share of the others' median is stuck, */
const STUCK_SHARE = 0.1;
/** when they are this wet, */
const STUCK_MEDIAN_MM = 10;
/** and there are this many of them. */
const STUCK_OTHERS = 3;
/** With fewer of its readings than this, a total would look like little rain. */
const MIN_READ_SHARE = 0.8;

/** Every reading of at most 10 stations, stamped in UTC. */
export const readingsUrl = (ids: string[], from: Date, to: Date) => {
  const query = new URLSearchParams([
    ...ids.map((id) => ["station_prefix_ids[]", id]),
    ["start_date", from.toISOString()],
    ["end_date", to.toISOString()],
    ["group_type", "minute"],
  ]);
  return `https://cth.daee.sp.gov.br/sibh/api/v2/measurements?${query}`;
};

const ResponseSchema = z.object({ measurements: z.array(z.unknown()) });
const RowSchema = z.object({
  station_prefix_id: z.coerce.string().min(1),
  // "2026/12/17 04:00", in UTC.
  date: z
    .string()
    .regex(/^\d{4}\/\d\d\/\d\d \d\d:\d\d$/)
    .transform((d) =>
      Date.parse(`${d.replaceAll("/", "-").replace(" ", "T")}Z`),
    )
    .pipe(z.number()),
  value: z.number(),
});

/**
 * Each station's readings. One with an impossible value is left out. Throws on
 * a strange response.
 */
export function parseReadings(raw: unknown): Map<string, Reading[]> {
  const { measurements } = ResponseSchema.parse(raw);
  const stations = new Map<string, Reading[]>();
  const broken = new Set<string>();
  let malformed = 0;
  for (const item of measurements) {
    const row = RowSchema.safeParse(item);
    if (!row.success) {
      malformed++;
      continue;
    }
    const { station_prefix_id: id, date: at, value: mm } = row.data;
    if (mm < 0 || mm > MAX_READING_MM) broken.add(id);
    const readings = stations.get(id);
    if (readings) readings.push({ at, mm });
    else stations.set(id, [{ at, mm }]);
  }
  // A few bad rows are noise; most of them mean the format changed.
  if (malformed > measurements.length / 2)
    throw new Error(
      `SIBH readings: ${malformed} of ${measurements.length} rows malformed`,
    );
  for (const id of broken) stations.delete(id);
  return stations;
}

/** Up to three gauges within 3 km, nearest first; none for an unplaced flood. */
export function gaugesFor(
  flood: Flood,
  gauges: Gauge[],
): { gauge: Gauge; km: number }[] {
  return gauges
    .flatMap((gauge) => {
      const km = OWNERS.has(gauge.owner) ? floodKm(flood, gauge) : null;
      return km === null || km > MAX_KM ? [] : [{ gauge, km }];
    })
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_GAUGES);
}

const sum = (readings: Reading[]) => readings.reduce((t, r) => t + r.mm, 0);

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const half = sorted.length / 2;
  return (
    ((sorted[Math.ceil(half) - 1] ?? 0) + (sorted[Math.floor(half)] ?? 0)) / 2
  );
}

/** A gauge's usual time between readings; SIBH's own figure is unreliable. */
function spacing(readings: Reading[]) {
  const times = readings.map((r) => r.at).sort((a, b) => a - b);
  return median(times.slice(1).map((at, i) => at - (times[i] ?? at)));
}

/** Without the gauges stuck near zero among wet ones. */
export function trusted(
  readings: Map<string, Reading[]>,
): Map<string, Reading[]> {
  const totals = [...readings].map(([id, rows]) => [id, sum(rows)] as const);
  return new Map(
    [...readings].filter(([id, rows]) => {
      const others = totals.flatMap(([other, mm]) =>
        other === id ? [] : [mm],
      );
      if (others.length < STUCK_OTHERS) return true;
      const usual = median(others);
      return usual < STUCK_MEDIAN_MM || sum(rows) >= STUCK_SHARE * usual;
    }),
  );
}

/**
 * The rain at the nearest gauge that read in each of the hours around the
 * flood's start, with few readings missing, or null when none did: missing is
 * not zero.
 */
export function rainNear(
  flood: Flood,
  near: { gauge: Gauge; km: number }[],
  readings: Map<string, Reading[]>,
): FloodRain | null {
  const start = Date.parse(flood.startsAt);
  const from = start - RAIN_BEFORE_MS;
  const to = start + RAIN_AFTER_MS;
  for (const { gauge, km } of near) {
    const all = readings.get(gauge.id) ?? [];
    const rows = all.filter((r) => r.at > from && r.at <= to);
    const hours = new Set(rows.map((r) => Math.ceil((r.at - from) / HOUR_MS)));
    if (hours.size < (to - from) / HOUR_MS) continue;
    if (rows.length < (MIN_READ_SHARE * (to - from)) / spacing(all)) continue;
    return {
      station: gauge.name,
      km,
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      mm: Math.round(sum(rows) * 10) / 10,
    };
  }
  return null;
}
