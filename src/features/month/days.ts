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
 * station must also be heard between each pair.
 */
export function parseDay(windows: unknown[]): DayTotal[] {
  // `readWindow` uses the hours only to label its errors.
  const read = windows.map((window) => readWindow(window, 24, DaySchema));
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
/** A gauge under this share of its neighbours' rain may be clogged. */
const SUSPECT_SHARE = 0.2;
/** Under this much rain around it, a low gauge proves nothing. */
const SUSPECT_MIN_MM = 20;

export function addUp(
  days: DayTotal[][],
  at: Map<string, { lat: number; lon: number }>,
): MonthTotal[] {
  const sums = new Map<string, { mm: number; days: number }>();
  for (const { id, mm } of days.flat()) {
    const sum = sums.get(id) ?? { mm: 0, days: 0 };
    sums.set(id, { mm: sum.mm + mm, days: sum.days + 1 });
  }
  const placed = [...sums].flatMap(([id, sum]) => {
    const point = at.get(id);
    return point ? [{ id, point, perDay: sum.mm / sum.days }] : [];
  });
  return [...sums].map(([id, sum]) => {
    const point = at.get(id);
    let suspect = false;
    if (point) {
      const nearest = placed
        .filter((other) => other.id !== id)
        .map((other) => ({
          km: distanceKm(point, other.point),
          perDay: other.perDay,
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, NEIGHBOURS);
      if (nearest.length === NEIGHBOURS) {
        const median = nearest.map((n) => n.perDay).sort((a, b) => a - b)[1]!;
        suspect =
          sum.mm / sum.days < SUSPECT_SHARE * median &&
          median * sum.days >= SUSPECT_MIN_MM;
      }
    }
    return { id, mm: Math.round(sum.mm * 10) / 10, days: sum.days, suspect };
  });
}
