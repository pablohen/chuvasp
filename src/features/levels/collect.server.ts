import type { Db } from "mongodb";
import { recordSource } from "~/features/rain/collect.server";
import { fetchJson } from "~/lib/fetch-json.server";
import {
  type LevelReading,
  type LevelWindow,
  levelUrl,
  parseLevels,
} from "./parse";

export type LevelDoc = Omit<LevelReading, "id"> & { _id: string };

/**
 * Reads SIBH's level stations and stores their latest state. All or nothing,
 * like rain: if any window fails, the last levels stay. Database errors are
 * thrown.
 */
export async function collectLevels(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; stations: number }> {
  const fetchWindow = (hours: LevelWindow) =>
    fetchJson(levelUrl(hours), `SIBH ${hours} h`, fetcher);
  let stations: LevelReading[];
  try {
    const [h1, h3, h24] = await Promise.all([
      fetchWindow(1),
      fetchWindow(3),
      fetchWindow(24),
    ]);
    stations = parseLevels({ 1: h1, 3: h3, 24: h24 });
  } catch (err) {
    console.error("level collection failed:", err);
    await recordSource(db, "levels", now, err);
    return { ok: false, stations: 0 };
  }

  const levels = db.collection<LevelDoc>("levels");
  await levels.bulkWrite(
    stations.map(({ id, ...station }) => ({
      replaceOne: { filter: { _id: id }, replacement: station, upsert: true },
    })),
    { ordered: false },
  );
  // A station that left the list keeps its place, but its trend is over.
  await levels.updateMany(
    { _id: { $nin: stations.map((s) => s.id) } },
    { $set: { trend: null, changeCm: null } },
  );
  await recordSource(db, "levels", now, null);
  return { ok: true, stations: stations.length };
}
