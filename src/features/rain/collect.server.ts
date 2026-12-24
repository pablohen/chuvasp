import type { Db } from "mongodb";
import { fetchJson } from "~/lib/fetch-json.server";
import {
  correctInmet,
  INMET_EARLY_HOURS,
  parseRain,
  rainUrl,
  type StationReading,
} from "./sibh";

/** One collection run. TTL-deleted after 7 days. */
export type SnapshotDoc = {
  /** The run's 15-minute slot, "2026-12-22T20:45Z", so re-runs replace it. */
  _id: string;
  /** When the run really happened. */
  at: Date;
  readings: {
    id: string;
    h1: number | null;
    h6: number | null;
    h24: number | null;
  }[];
};

export type StationDoc = {
  _id: string;
  name: string;
  owner: string;
  city: string;
  lat: number;
  lon: number;
  gap: number;
  lastAt: Date;
  /** When a run last saw an impossible total; dropped after 24 hours. */
  brokenAt?: Date;
  /** SIBH stamps its readings `INMET_EARLY_HOURS` early. */
  early?: true;
};

export type SourceDoc = {
  _id: "rain" | "levels" | "inmet" | "cemaden" | "floods";
  lastAttemptAt: Date;
  lastSuccessAt: Date | null;
  /**
   * For warnings, the last success that covered the whole state. Versions from
   * before it don't write this: then it is missing, or older than
   * `lastSuccessAt`.
   */
  stateAt?: Date;
  lastError: string | null;
};

const HOUR_MS = 3600_000;
const SLOT_MS = 15 * 60_000;
const SNAPSHOT_TTL_SECONDS = 7 * 24 * 3600;

const slotId = (at: Date) =>
  `${new Date(Math.floor(at.getTime() / SLOT_MS) * SLOT_MS).toISOString().slice(0, 16)}Z`;

/** Records a source's latest attempt; `error` is null when it worked. */
export async function recordSource(
  db: Db,
  id: SourceDoc["_id"],
  now: Date,
  error: unknown,
  { statewide = false } = {},
): Promise<void> {
  const sources = db.collection<SourceDoc>("sources");
  if (error === null) {
    await sources.updateOne(
      { _id: id },
      {
        $set: { lastAttemptAt: now, lastError: null },
        // Overlapping runs may finish out of order.
        $max: { lastSuccessAt: now, ...(statewide && { stateAt: now }) },
      },
      { upsert: true },
    );
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  await sources.updateOne(
    { _id: id },
    {
      $set: { lastAttemptAt: now, lastError: message.slice(0, 200) },
      $setOnInsert: { lastSuccessAt: null },
    },
    { upsert: true },
  );
}

/**
 * An impossible total stays inside the longer windows after the shorter one
 * has moved on, where it can pass for heavy rain. Hides each window until
 * the spike has left it.
 */
function hideSpikes(
  stations: StationReading[],
  brokenBefore: Map<string, Date | undefined>,
  now: Date,
): (Omit<StationReading, "spiked"> & { brokenAt?: Date })[] {
  return stations.map(({ spiked, ...station }) => {
    const brokenAt = spiked ? now : brokenBefore.get(station.id);
    if (!brokenAt) return station;
    const hours = (now.getTime() - brokenAt.getTime()) / HOUR_MS;
    if (hours > 24) return station;
    return {
      ...station,
      h6: hours > 6 ? station.h6 : null,
      h24: null,
      brokenAt,
    };
  });
}

/**
 * Reads SIBH and stores one snapshot. All or nothing: if any window fails,
 * the previous snapshot stays, since a partial one would show stations that
 * did report as silent. Database errors are thrown.
 */
export async function collectRain(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; stations: number }> {
  const fetchWindow = (hours: number) =>
    fetchJson(rainUrl(hours), `SIBH ${hours} h`, fetcher);
  /** The three windows, each `extra` hours longer. */
  const read = async (extra: number) => {
    const [h1, h6, h24] = await Promise.all([
      fetchWindow(1 + extra),
      fetchWindow(6 + extra),
      fetchWindow(24 + extra),
    ]);
    return parseRain({ 1: h1, 6: h6, 24: h24 });
  };
  let parsed: StationReading[];
  try {
    const [usual, late] = await Promise.all([read(0), read(INMET_EARLY_HOURS)]);
    parsed = correctInmet(usual, late, now);
  } catch (err) {
    console.error("rain collection failed:", err);
    await recordSource(db, "rain", now, err);
    return { ok: false, stations: 0 };
  }

  const stationDocs = db.collection<StationDoc>("stations");
  const broken = await stationDocs
    .find({ brokenAt: { $exists: true } })
    .toArray();
  const stations = hideSpikes(
    parsed,
    new Map(broken.map((s) => [s._id, s.brokenAt])),
    now,
  );

  const snapshots = db.collection<SnapshotDoc>("snapshots");
  await snapshots.createIndex(
    { at: 1 },
    { expireAfterSeconds: SNAPSHOT_TTL_SECONDS },
  );
  await stationDocs.bulkWrite(
    stations.map(({ id, h1: _h1, h6: _h6, h24: _h24, ...station }) => ({
      replaceOne: { filter: { _id: id }, replacement: station, upsert: true },
    })),
    { ordered: false },
  );
  await snapshots.replaceOne(
    { _id: slotId(now) },
    {
      at: now,
      readings: stations.map(({ id, h1, h6, h24 }) => ({ id, h1, h6, h24 })),
    },
    { upsert: true },
  );
  await recordSource(db, "rain", now, null);
  return { ok: true, stations: stations.length };
}
