import type { Db } from "mongodb";
import { parseRain, rainUrl } from "./sibh";
import type { RainWindow } from "./windows";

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
};

export type SourceDoc = {
  _id: "rain";
  lastAttemptAt: Date;
  lastSuccessAt: Date | null;
  lastError: string | null;
};

const SLOT_MS = 15 * 60_000;
const SNAPSHOT_TTL_SECONDS = 7 * 24 * 3600;
const TIMEOUT_MS = 20_000;

const slotId = (at: Date) =>
  `${new Date(Math.floor(at.getTime() / SLOT_MS) * SLOT_MS).toISOString().slice(0, 16)}Z`;

async function fetchWindow(
  hours: RainWindow,
  fetcher: typeof fetch,
): Promise<unknown> {
  const attempt = async () => {
    const res = await fetcher(rainUrl(hours), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`SIBH ${hours} h: HTTP ${res.status}`);
    return res.json();
  };
  try {
    return await attempt();
  } catch {
    return attempt();
  }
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
  const sources = db.collection<SourceDoc>("sources");
  let stations: ReturnType<typeof parseRain>;
  try {
    const [h1, h6, h24] = await Promise.all([
      fetchWindow(1, fetcher),
      fetchWindow(6, fetcher),
      fetchWindow(24, fetcher),
    ]);
    stations = parseRain({ 1: h1, 6: h6, 24: h24 });
  } catch (err) {
    console.error("rain collection failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    await sources.updateOne(
      { _id: "rain" },
      {
        $set: { lastAttemptAt: now, lastError: message.slice(0, 200) },
        $setOnInsert: { lastSuccessAt: null },
      },
      { upsert: true },
    );
    return { ok: false, stations: 0 };
  }

  const snapshots = db.collection<SnapshotDoc>("snapshots");
  await snapshots.createIndex(
    { at: 1 },
    { expireAfterSeconds: SNAPSHOT_TTL_SECONDS },
  );
  await db.collection<StationDoc>("stations").bulkWrite(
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
  await sources.updateOne(
    { _id: "rain" },
    { $set: { lastAttemptAt: now, lastSuccessAt: now, lastError: null } },
    { upsert: true },
  );
  return { ok: true, stations: stations.length };
}
