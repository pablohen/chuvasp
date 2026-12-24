import type { Db } from "mongodb";
import { recordSource, type SourceDoc } from "~/features/rain/collect.server";
import type { NowResponse } from "~/features/rain/schemas";
import { fetchText } from "~/lib/fetch-json.server";
import { isShown } from "./active";
import { DAY_MS, dayOf, FIRST_DAY } from "./days";
import { floodsUrl, type ParsedFlood, parseFloods } from "./parse";
import {
  knowsDistrict,
  loadStreets,
  PLACE_VERSION,
  type Place,
  placeFlood,
} from "./place";
import { currentFloods, toFlood } from "./stored.server";

/** Kept forever; see `loadFloods` for which ones are current. */
export type FloodDoc = Omit<ParsedFlood, "id"> & {
  _id: string;
  place: Place;
  /** The last successful read of its day that listed it. */
  lastSeenAt: Date;
};

export type FloodDayDoc = {
  /** "2026-12-16", Brasília. */
  _id: string;
  /** The last successful read; null if there was none. */
  readAt: Date | null;
  count: number;
  /** The `PLACE_VERSION` that placed its floods; 0 without the streets. */
  placeVersion: number;
  /** When a past day couldn't be read or placed; see `missingDays`. */
  failedAt: Date | null;
};

/** CGE answers through a cache. As old as the map calls stale. */
const MAX_AGE_MS = 45 * 60_000;
const FILL_PER_RUN = 6;
const RETRY_MS = DAY_MS;
/**
 * How far into a run the last request may start. Each takes up to 20 s, so
 * the worst run is 45 s of the function's 60: yesterday starting at 25 s.
 */
const YESTERDAY_BEFORE_MS = 25_000;
const FILL_BEFORE_MS = 10_000;

/** Midnight in Brasília, UTC−3 all year since 2019. */
const startOf = (day: string) => new Date(`${day}T00:00:00-03:00`);
const dayBefore = (day: string) =>
  dayOf(new Date(startOf(day).getTime() - DAY_MS));
const hasEnded = (day: string, at: Date) =>
  at.getTime() >= startOf(day).getTime() + DAY_MS;

/**
 * Each flood's place, or null if the streets can't be loaded. Districts that
 * aren't known are logged, unless they are already in `unknown`.
 */
async function placeAll(
  floods: ParsedFlood[],
  unknown: Set<string>,
): Promise<Place[] | null> {
  if (floods.length === 0) return [];
  try {
    const streets = await loadStreets();
    for (const { district } of floods) {
      if (unknown.has(district) || knowsDistrict(district, streets)) continue;
      unknown.add(district);
      console.error(`CGE: unknown district "${district}"`);
    }
    return floods.map((flood) => placeFlood(flood, streets));
  } catch (err) {
    console.error("placing floods failed:", err);
    return null;
  }
}

/**
 * Replaces a document unless a later run already wrote it: overlapping runs
 * may finish out of order.
 */
const unlessNewer = (field: string, now: Date, replacement: object) => [
  { $replaceWith: { $cond: [{ $gt: [field, now] }, "$$ROOT", replacement] } },
];

/** Stores one day's floods and returns how many there are. */
async function storeDay(
  db: Db,
  day: string,
  now: Date,
  floods: ParsedFlood[],
  unknownDistricts: Set<string>,
): Promise<number> {
  const places = await placeAll(floods, unknownDistricts);
  if (floods.length > 0) {
    const docs = db.collection<FloodDoc>("floods");
    await docs.createIndex({ day: 1 });
    await docs.bulkWrite(
      floods.map(({ id: _id, ...flood }, i) => ({
        updateOne: {
          filter: { _id },
          update: unlessNewer("$lastSeenAt", now, {
            $mergeObjects: [
              { $literal: { _id, ...flood, lastSeenAt: now } },
              {
                place: places
                  ? { $literal: places[i] }
                  : // Without the streets, a place found before still holds.
                    { $ifNull: ["$place", { precision: "none" }] },
              },
            ],
          }),
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }
  // Last: `loadFloods` relies on the floods being written first.
  const doc: FloodDayDoc = {
    _id: day,
    readAt: now,
    count: floods.length,
    placeVersion: places ? PLACE_VERSION : 0,
    failedAt: !places && hasEnded(day, now) ? now : null,
  };
  await db
    .collection<FloodDayDoc>("floodDays")
    .updateOne({ _id: day }, unlessNewer("$readAt", now, { $literal: doc }), {
      upsert: true,
    });
  return floods.length;
}

/**
 * Past days to read, newest first. A day is missing until it has been read
 * after it ended, and again when `PLACE_VERSION` goes up. One that couldn't
 * be read, or was read without the streets, waits 24 hours.
 */
async function missingDays(
  db: Db,
  newest: string,
  now: Date,
): Promise<string[]> {
  const known = new Map(
    (await db.collection<FloodDayDoc>("floodDays").find().toArray()).map(
      (doc) => [doc._id, doc],
    ),
  );
  const missing: string[] = [];
  for (
    let day = newest;
    day >= FIRST_DAY && missing.length < FILL_PER_RUN;
    day = dayBefore(day)
  ) {
    const doc = known.get(day);
    const done =
      doc?.readAt &&
      hasEnded(day, doc.readAt) &&
      doc.placeVersion >= PLACE_VERSION;
    const waiting =
      doc?.failedAt && now.getTime() - doc.failedAt.getTime() < RETRY_MS;
    if (!done && !waiting) missing.push(day);
  }
  return missing;
}

/**
 * Reads today's floods from CGE, then yesterday's until noon and for as long
 * as one is open, since CGE closes some later, then a few days still missing
 * from the history. One request at a time. `ok` covers today and yesterday;
 * `floods` counts today's and `filled` the missing days read. Database errors
 * are thrown.
 */
export async function collectFloods(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; floods: number; filled: number }> {
  const startedMs = performance.now();
  const before = (ms: number) => performance.now() - startedMs < ms;
  const today = dayOf(now);
  const yesterday = dayBefore(today);
  const unknownDistricts = new Set<string>();
  /** Returns CGE's errors; those from the database are thrown. */
  const readDay = async (day: string, attempts?: 1) => {
    let floods: ParsedFlood[];
    try {
      const page = await fetchText(
        floodsUrl(day),
        `CGE ${day}`,
        fetcher,
        attempts,
        // An older day is settled: any copy made after it ended will do.
        (day >= yesterday
          ? MAX_AGE_MS
          : now.getTime() - startOf(day).getTime() - DAY_MS) / 1000,
      );
      floods = parseFloods(page, day);
    } catch (error) {
      console.error(`floods collection failed for ${day}:`, error);
      return { error };
    }
    return { count: await storeDay(db, day, now, floods, unknownDistricts) };
  };

  const read = await readDay(today);
  if ("error" in read) {
    await recordSource(db, "floods", now, read.error);
    return { ok: false, floods: 0, filled: 0 };
  }

  const rereadYesterday =
    now.getTime() < startOf(today).getTime() + DAY_MS / 2 ||
    // Those of yesterday are only returned while open.
    (await loadFloods(db, now)).items.some((f) => f.day === yesterday);
  let error: unknown = null;
  if (rereadYesterday) {
    const again = before(YESTERDAY_BEFORE_MS)
      ? await readDay(yesterday, 1)
      : { error: new Error(`CGE ${yesterday}: not read, out of time`) };
    if ("error" in again) error = again.error;
  }
  // Only now: today's success would briefly hide that yesterday is failing.
  await recordSource(db, "floods", now, error);
  if (error !== null)
    // Today was read all the same.
    await db
      .collection<SourceDoc>("sources")
      .updateOne({ _id: "floods" }, { $max: { lastSuccessAt: now } });

  let filled = 0;
  const newest = rereadYesterday ? dayBefore(yesterday) : yesterday;
  for (const day of await missingDays(db, newest, now)) {
    if (!before(FILL_BEFORE_MS)) break;
    const past = await readDay(day, 1);
    if ("error" in past)
      await db.collection<FloodDayDoc>("floodDays").updateOne(
        { _id: day },
        {
          $set: { failedAt: now },
          $setOnInsert: { readAt: null, count: 0, placeVersion: 0 },
        },
        { upsert: true },
      );
    else filled++;
  }
  return { ok: error === null, floods: read.count, filled };
}

/**
 * Today's floods, and yesterday's still open, for GET /api/now. See
 * `isShown`, and `isCurrent` for which ones count and why days are read first.
 */
export async function loadFloods(
  db: Db,
  now: Date,
): Promise<NonNullable<NowResponse["floods"]>> {
  const today = dayOf(now);
  const [source, days] = await Promise.all([
    db.collection<SourceDoc>("sources").findOne({ _id: "floods" }),
    db
      .collection<FloodDayDoc>("floodDays")
      .find({ _id: { $in: [today, dayBefore(today)] } })
      .toArray(),
  ]);
  const current = days.flatMap(({ _id: day, readAt }) =>
    readAt ? [currentFloods(day, readAt)] : [],
  );
  const docs =
    current.length > 0
      ? await db.collection<FloodDoc>("floods").find({ $or: current }).toArray()
      : [];
  const floods = docs.map(toFlood);
  return {
    status: {
      lastSuccessAt: source?.lastSuccessAt?.toISOString() ?? null,
      failing: Boolean(source?.lastError),
    },
    items: floods.filter((f) => isShown(f, now.getTime())),
  };
}
