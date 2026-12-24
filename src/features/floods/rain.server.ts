import type { Db } from "mongodb";
import { fetchJson } from "~/lib/fetch-json.server";
import type { StationDoc } from "../rain/collect.server";
import type { FloodDayDoc, FloodDoc } from "./collect.server";
import { DAY_MS, HOUR_MS, isUnsettled, readEarly } from "./days";
import {
  type FloodRain,
  gaugesFor,
  parseReadings,
  RAIN_AFTER_MS,
  RAIN_BEFORE_MS,
  rainNear,
  type Reading,
  readingsUrl,
  trusted,
} from "./rain";
import { currentFloods, toFlood } from "./stored.server";

/** Raise it when the rules in `rain.ts` change: every day is then redone. */
export const RAIN_VERSION = 1;

export type FloodRainDoc = {
  /** The day. */
  _id: string;
  /** `floodDays.readAt` when it was worked out; another value means redo. */
  floodsReadAt: Date | null;
  version: number;
  failedAt: Date | null;
  /** By flood id. A flood without a gauge to speak for it isn't here. */
  items: Record<string, FloodRain>;
};

const RETRY_MS = 24 * HOUR_MS;
/** The most stations SIBH answers for. */
const PER_REQUEST = 10;
const AT_A_TIME = 2;
/** How far into a run the last request may start. Each takes up to 20 s. */
const LAST_REQUEST_MS = 25_000;

/**
 * The newest day with floods, settled and read after it ended, whose rain
 * isn't stored for that read. One that failed waits 24 hours.
 */
async function missingDay(
  db: Db,
  now: Date,
): Promise<{ day: string; readAt: Date } | null> {
  const [days, done] = await Promise.all([
    db
      .collection<FloodDayDoc>("floodDays")
      .find({ count: { $gt: 0 } })
      .sort({ _id: -1 })
      .toArray(),
    db
      .collection<FloodRainDoc>("floodRain")
      .find({}, { projection: { items: 0 } })
      .toArray(),
  ]);
  const known = new Map(done.map((doc) => [doc._id, doc]));
  for (const { _id: day, readAt } of days) {
    if (!readAt || isUnsettled(day, now)) continue;
    if (readEarly(day, readAt.toISOString())) continue;
    const doc = known.get(day);
    if (
      doc?.floodsReadAt?.getTime() === readAt.getTime() &&
      doc.version >= RAIN_VERSION
    )
      continue;
    if (doc?.failedAt && now.getTime() - doc.failedAt.getTime() < RETRY_MS)
      continue;
    return { day, readAt };
  }
  return null;
}

/** Every reading of these gauges around the day; throws if a request fails. */
async function readGauges(
  ids: string[],
  day: string,
  startedMs: number,
  fetcher: typeof fetch,
): Promise<Map<string, Reading[]>> {
  const start = Date.parse(`${day}T00:00:00-03:00`);
  const from = new Date(start - RAIN_BEFORE_MS);
  const to = new Date(start + DAY_MS + RAIN_AFTER_MS);
  const readings = new Map<string, Reading[]>();
  const read = async (some: string[]) => {
    if (performance.now() - startedMs >= LAST_REQUEST_MS)
      throw new Error("not asked, out of time");
    const raw = await fetchJson(
      readingsUrl(some, from, to),
      "SIBH readings",
      fetcher,
      1,
    );
    const found = parseReadings(raw);
    if ((raw as { measurements: unknown[] }).measurements.length === 0)
      throw new Error("SIBH readings: none for a whole request");
    for (const [id, rows] of found) readings.set(id, rows);
  };
  const requests: string[][] = [];
  for (let i = 0; i < ids.length; i += PER_REQUEST)
    requests.push(ids.slice(i, i + PER_REQUEST));
  // Each worker takes the next request, until one fails.
  const errors: unknown[] = [];
  const work = async () => {
    for (;;) {
      const some = errors.length === 0 && requests.shift();
      if (!some) return;
      await read(some).catch((err) => errors.push(err));
    }
  };
  await Promise.all(Array.from({ length: AT_A_TIME }, work));
  if (errors.length > 0) throw errors[0];
  if (readings.size === 0) throw new Error("SIBH readings: no usable gauge");
  return readings;
}

/**
 * Works out the rain near one past day's floods and stores it. All or nothing:
 * a missing gauge would pass for one that has no readings. Database errors are
 * thrown.
 */
export async function collectFloodRain(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; day: string | null }> {
  const startedMs = performance.now();
  const missing = await missingDay(db, now);
  if (!missing) return { ok: true, day: null };
  const { day, readAt } = missing;
  const [docs, stations] = await Promise.all([
    db
      .collection<FloodDoc>("floods")
      .find(currentFloods(day, readAt))
      .toArray(),
    db.collection<StationDoc>("stations").find().toArray(),
  ]);
  const gauges = stations.map(({ _id: id, ...station }) => ({
    id,
    ...station,
  }));
  const floods = docs
    .map(toFlood)
    .filter((flood) => flood.place.precision !== "none")
    .map((flood) => ({ flood, near: gaugesFor(flood, gauges) }));
  const ids = new Set(
    floods.flatMap(({ near }) => near.map((n) => n.gauge.id)),
  );

  const rains = db.collection<FloodRainDoc>("floodRain");
  const items: FloodRainDoc["items"] = {};
  try {
    if (floods.length > 0 && gauges.length === 0)
      throw new Error("no station is known");
    const readings =
      ids.size > 0
        ? trusted(await readGauges([...ids], day, startedMs, fetcher))
        : new Map<string, Reading[]>();
    for (const { flood, near } of floods) {
      const rain = rainNear(flood, near, readings);
      if (rain) items[flood.id] = rain;
    }
  } catch (err) {
    console.error(`rain near the floods of ${day} failed:`, err);
    await rains.updateOne(
      { _id: day },
      {
        $set: { failedAt: now },
        $setOnInsert: { floodsReadAt: null, version: 0, items: {} },
      },
      { upsert: true },
    );
    return { ok: false, day };
  }
  await rains.replaceOne(
    { _id: day },
    { floodsReadAt: readAt, version: RAIN_VERSION, failedAt: null, items },
    { upsert: true },
  );
  return { ok: true, day };
}
