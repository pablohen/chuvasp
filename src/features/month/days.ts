import { z } from "zod";
import { DAY_MS, HOUR_MS } from "~/features/floods/days";
import { INMET_EARLY_HOURS, readWindow, StationSchema } from "../rain/sibh";
import { distanceKm } from "../rain/view";

export type DayTotal = { id: string; mm: number };

const MARGIN_HOURS = 2 / 60;

const QUARTER_HOURS = 6;
/** The four quarters' starts and the day's end, in hours from its start. */
const QUARTERS = [0, 1, 2, 3, 4].map((i) => i * QUARTER_HOURS);

/**
 * Hours from now back to each window's start, plus 2 minutes of margin, from
 * the day's start to its end. INMET's stations (`early`) need only those two:
 * they send 24 readings a day, so the count says enough.
 */
export function dayWindows(day: string, now: Date, early = false): number[] {
  const start = Date.parse(`${day}T00:00:00-03:00`);
  const extra = MARGIN_HOURS + (early ? INMET_EARLY_HOURS : 0);
  return (early ? [0, DAY_MS / HOUR_MS] : QUARTERS).map(
    (hour) => (now.getTime() - start) / HOUR_MS - hour + extra,
  );
}

const DaySchema = StationSchema.extend({
  qtd: z.coerce.number(),
  min_value: z.number(),
  max_value: z.number(),
});

/** Fewer readings than this and the station was silent for part of the day. */
const MIN_READINGS = 20;
/**
 * Stations said to report more than hourly must have this share of their
 * readings. Longer gaps aren't trusted: they are often wrong.
 */
const MIN_SHARE = 0.8;
const MIN_PER_QUARTER = 3;
/** Above these the gauge is broken, as in `parseRain`. */
const MAX_READING_MM = 200;
const MAX_DAY_MM = 700;

/**
 * The stations with a trustworthy total for the day; the others are absent.
 * `windows` go from the day's start to its end; with more than those two, a
 * station must also be heard between each pair. `hours`, each window's, only
 * label errors.
 */
export function parseDay(windows: unknown[], hours: number[] = []): DayTotal[] {
  const read = windows.map((window, i) =>
    readWindow(window, Number((hours[i] ?? 24).toFixed(1)), DaySchema),
  );
  return [...read[0]!].flatMap(([id, first]) => {
    const seen = read.map((window) => window.get(id));
    const counts = seen.map((s) => s?.qtd ?? 0);
    const readings = first.qtd - counts.at(-1)!;
    const gap = first.measurement_gap;
    if (readings < MIN_READINGS) return [];
    if (gap < 60 && readings < (MIN_SHARE * 24 * 60) / gap) return [];
    if (
      windows.length > 2 &&
      counts.slice(1).some((next, i) => counts[i]! - next < MIN_PER_QUARTER)
    )
      return [];
    if (seen.some((s) => s && s.min_value < 0)) return [];
    if (first.max_value > MAX_READING_MM) return [];
    // Adding 0 turns the −0 of float noise into 0.
    const mm =
      Math.round((first.value - (seen.at(-1)?.value ?? 0)) * 10) / 10 + 0;
    return mm < 0 || mm > MAX_DAY_MM ? [] : [{ id, mm }];
  });
}

export type MonthTotal = {
  id: string;
  mm: number;
  days: number;
  suspect: boolean;
};

const NEIGHBOURS = 3;
/** How many of the neighbours must speak against a gauge. */
const AGAINST = 2;
/** A neighbour must have this share of the station's days. */
const SHARED_DAYS = 0.8;
/** A gauge under this share of a neighbour's rain may be clogged. */
const SUSPECT_SHARE = 0.2;
/** Under this much rain around it, a low gauge proves nothing. */
const SUSPECT_MIN_MM = 20;

type Point = { lat: number; lon: number };
/** A station's rain, by the day's index in the month. */
type Station = { days: (number | undefined)[]; count: number; point?: Point };

const tenths = (mm: number) => Math.round(mm * 10) / 10;

/** Whether two of its three nearest neighbours measured far more than it. */
function isSuspect(station: Station, others: Station[]): boolean {
  const { days, count, point } = station;
  if (!point) return false;
  const nearest: { km: number; other: Station }[] = [];
  for (const other of others) {
    if (other === station || !other.point) continue;
    const km = distanceKm(point, other.point);
    if (nearest.length === NEIGHBOURS && km >= nearest.at(-1)!.km) continue;
    // Only now: it is far dearer than the distance.
    let shared = 0;
    days.forEach((mm, day) => {
      if (mm !== undefined && other.days[day] !== undefined) shared++;
    });
    if (shared < SHARED_DAYS * count) continue;
    nearest.push({ km, other });
    nearest.sort((a, b) => a.km - b.km);
    nearest.length = Math.min(nearest.length, NEIGHBOURS);
  }
  if (nearest.length < NEIGHBOURS) return false;
  const against = nearest.filter(({ other }) => {
    let own = 0;
    let theirs = 0;
    days.forEach((mm, day) => {
      const their = other.days[day];
      if (mm === undefined || their === undefined) return;
      own += mm;
      theirs += their;
    });
    return (
      tenths(theirs) >= SUSPECT_MIN_MM &&
      tenths(own) < SUSPECT_SHARE * tenths(theirs)
    );
  });
  return against.length >= AGAINST;
}

export function addUp(
  days: DayTotal[][],
  at: Map<string, Point>,
): MonthTotal[] {
  const stations = new Map<string, Station>();
  days.forEach((readings, day) => {
    for (const { id, mm } of readings) {
      let station = stations.get(id);
      if (!station) {
        station = { days: [], count: 0, point: at.get(id) };
        stations.set(id, station);
      }
      station.days[day] = mm;
      station.count++;
    }
  });
  const all = [...stations.values()];
  return [...stations].map(([id, station]) => ({
    id,
    mm: tenths(station.days.reduce<number>((sum, mm) => sum + (mm ?? 0), 0)),
    days: station.count,
    suspect: isSuspect(station, all),
  }));
}
