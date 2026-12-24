import { z } from "zod";
import { DAY_MS, HOUR_MS } from "~/features/floods/days";
import { INMET_EARLY_HOURS, readWindow, StationSchema } from "../rain/sibh";
import { distanceKm } from "../rain/view";

export type DayTotal = { id: string; mm: number };

const MARGIN_HOURS = 2 / 60;

/** Hours from now back to the day's start and end, plus 2 minutes of margin. */
export function dayWindows(
  day: string,
  now: Date,
  early = false,
): { long: number; short: number } {
  const start = Date.parse(`${day}T00:00:00-03:00`);
  const extra = MARGIN_HOURS + (early ? INMET_EARLY_HOURS : 0);
  const since = (at: number) => (now.getTime() - at) / HOUR_MS + extra;
  return { long: since(start), short: since(start + DAY_MS) };
}

const DaySchema = StationSchema.extend({
  qtd: z.coerce.number(),
  min_value: z.number(),
  max_value: z.number(),
});

/** Fewer readings than this and the station was silent for part of the day. */
const MIN_READINGS = 20;
/** Above these the gauge is broken, as in `parseRain`. */
const MAX_READING_MM = 200;
const MAX_DAY_MM = 700;

/** The stations with a trustworthy total for the day; the others are absent. */
export function parseDay(long: unknown, short: unknown): DayTotal[] {
  // `readWindow` uses the hours only to label its errors.
  const since = readWindow(long, 24, DaySchema);
  const after = readWindow(short, 24, DaySchema);
  return [...since].flatMap(([id, l]) => {
    const s = after.get(id);
    if (l.qtd - (s?.qtd ?? 0) < MIN_READINGS) return [];
    if (l.min_value < 0 || (s && s.min_value < 0)) return [];
    if (l.max_value > MAX_READING_MM) return [];
    // Adding 0 turns the −0 of float noise into 0.
    const mm = Math.round((l.value - (s?.value ?? 0)) * 10) / 10 + 0;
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
