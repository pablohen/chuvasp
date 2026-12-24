import type { Db } from "mongodb";
import { fetchJson } from "~/lib/fetch-json.server";
import { DAY_MS, dayOf, HOUR_MS } from "../floods/days";
import type { StationDoc } from "../rain/collect.server";
import { rainUrl, readWindow, StationSchema } from "../rain/sibh";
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
/** How far into a run the last request may start, as for CGE's pages. */
const LAST_REQUEST_MS = 25_000;

/** The newest day still to read that SIBH's windows reach, if any. */
async function missingDay(db: Db, now: Date): Promise<string | null> {
  const hour = new Date(now.getTime() - 3 * HOUR_MS).getUTCHours();
  if (hour < READ_FROM_HOUR) return null;
  const days = db.collection<RainDayDoc>("rainDays");
  for (const ago of [1, 2]) {
    const day = dayOf(now.getTime() - ago * DAY_MS);
    if (dayWindows(day, now, true)[0]! > MAX_HOURS) break;
    if (!(await days.countDocuments({ _id: day }))) return day;
  }
  return null;
}

/**
 * The jobs' results, two started together at a time; after a failure no more
 * start.
 */
async function inPairs<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
  const results: T[] = [];
  for (let i = 0; i < jobs.length; i += 2) {
    const pair = jobs.slice(i, i + 2).map((job) => job());
    // Waits for both, so no request outlives the run.
    await Promise.allSettled(pair);
    results.push(...(await Promise.all(pair)));
  }
  return results;
}

/**
 * The day's totals. INMET's stations need other windows: those in `early`
 * longer ones, and one not in `known` can't be told apart yet, so is left out.
 */
async function readDay(
  day: string,
  now: Date,
  known: Set<string>,
  early: Set<string>,
  fetcher: typeof fetch,
): Promise<DayTotal[]> {
  const usual = dayWindows(day, now);
  const late = dayWindows(day, now, true);
  const [start, end] = [usual[0]!, usual.at(-1)!];
  const between = usual.slice(1, -1);
  // A total is its first window minus its last: a reading SIBH took in between
  // the two requests would make it wrong, so they start together.
  const [first, last, lateFirst, lateLast, ...quarters] = await inPairs(
    [start, end, ...late, ...between].map(
      (hours) => () =>
        fetchJson(rainUrl(hours), `SIBH ${hours.toFixed(1)} h`, fetcher),
    ),
  );
  const unknown = new Set(
    [...readWindow(first, Math.round(start), StationSchema).values()]
      .filter((s) => s.station_owner === "INMET")
      .map((s) => s.station_prefix_id)
      .filter((id) => !known.has(id)),
  );
  const readings = [
    ...parseDay([first, ...quarters, last], usual).filter(
      ({ id }) => !early.has(id) && !unknown.has(id),
    ),
    ...parseDay([lateFirst, lateLast], late).filter(({ id }) => early.has(id)),
  ];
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
  const startedMs = performance.now();
  // Retries are requests too, so the cut-off sits under them.
  const inTime = (async (url: string, init?: RequestInit) => {
    if (performance.now() - startedMs >= LAST_REQUEST_MS)
      throw new Error("not asked, out of time");
    return fetcher(url, init);
  }) as typeof fetch;
  const day = await missingDay(db, now);
  if (!day) return { ok: true, day: null };
  const stations = await db.collection<StationDoc>("stations").find().toArray();
  const early = new Set(stations.filter((s) => s.early).map((s) => s._id));
  const known = new Set(stations.map((s) => s._id));
  let readings: DayTotal[];
  try {
    readings = await readDay(day, now, known, early, inTime);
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
