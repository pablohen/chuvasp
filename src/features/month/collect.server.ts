import type { Db } from "mongodb";
import { fetchJson } from "~/lib/fetch-json.server";
import { DAY_MS, dayOf, HOUR_MS } from "../floods/days";
import type { StationDoc } from "../rain/collect.server";
import { rainUrl } from "../rain/sibh";
import {
  addUp,
  type DayTotal,
  dayWindows,
  type MonthTotal,
  parseDay,
} from "./days";

export type RainDayDoc = {
  _id: string /* "2026-12-24" */;
  at: Date;
  readings: DayTotal[];
};

export type RainMonthDoc = {
  _id: string /* "2026-12" */;
  at: Date;
  days: string[];
  stations: MonthTotal[];
};

/** A day is read from this hour on, when its late readings are in. */
const READ_FROM_HOUR = 2;
/** The longest window SIBH serves. */
const MAX_HOURS = 72;

/** The newest day still to read that SIBH's windows reach, if any. */
async function missingDay(db: Db, now: Date): Promise<string | null> {
  const hour = new Date(now.getTime() - 3 * HOUR_MS).getUTCHours();
  if (hour < READ_FROM_HOUR) return null;
  const days = db.collection<RainDayDoc>("rainDays");
  for (const ago of [1, 2]) {
    const day = dayOf(now.getTime() - ago * DAY_MS);
    if (dayWindows(day, now, true).long > MAX_HOURS) break;
    if (!(await days.countDocuments({ _id: day }))) return day;
  }
  return null;
}

/** The day's totals; INMET's stations, in `early`, need longer windows. */
async function readDay(
  day: string,
  now: Date,
  early: Set<string>,
  fetcher: typeof fetch,
): Promise<DayTotal[]> {
  const read = async (late: boolean) => {
    const windows = dayWindows(day, now, late);
    const [long, short] = await Promise.all(
      [windows.long, windows.short].map((hours) =>
        fetchJson(rainUrl(hours), `SIBH ${hours.toFixed(1)} h`, fetcher),
      ),
    );
    return parseDay(long, short).filter(({ id }) => early.has(id) === late);
  };
  const [usual, late] = await Promise.all([read(false), read(true)]);
  const readings = [...usual, ...late];
  if (!readings.length) throw new Error("no station with a total");
  return readings;
}

/**
 * Stores one day of each station's rain, and rebuilds its month. All or
 * nothing, like `collectRain`. Database errors are thrown.
 */
export async function collectRainDays(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; day: string | null }> {
  const day = await missingDay(db, now);
  if (!day) return { ok: true, day: null };
  const stations = await db.collection<StationDoc>("stations").find().toArray();
  const early = new Set(stations.filter((s) => s.early).map((s) => s._id));
  let readings: DayTotal[];
  try {
    readings = await readDay(day, now, early, fetcher);
  } catch (err) {
    console.error(`rain of ${day} failed:`, err);
    return { ok: false, day };
  }

  const month = day.slice(0, 7);
  const days = db.collection<RainDayDoc>("rainDays");
  const others = await days
    .find({ _id: { $gte: `${month}-01`, $lte: `${month}-31`, $ne: day } })
    .toArray();
  const all = [...others, { _id: day, at: now, readings }].sort((a, b) =>
    a._id.localeCompare(b._id),
  );
  // The month goes first: a stored day is never read again, so a failure in
  // between would leave the month without it.
  await db.collection<RainMonthDoc>("rainMonths").replaceOne(
    { _id: month },
    {
      at: now,
      days: all.map((d) => d._id),
      stations: addUp(
        all.map((d) => d.readings),
        new Map(stations.map((s) => [s._id, s])),
      ),
    },
    { upsert: true },
  );
  await days.replaceOne({ _id: day }, { at: now, readings }, { upsert: true });
  return { ok: true, day };
}
