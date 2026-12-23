import type { Db } from "mongodb";
import type { SnapshotDoc, SourceDoc, StationDoc } from "./collect.server";
import type { NowResponse } from "./schemas";

/** Silent stations stay on the map this long after their last reading. */
const KEEP_SILENT_MS = 7 * 24 * 3600_000;

/** The newest snapshot joined with its stations, for GET /api/now. */
export async function buildNow(db: Db, now: Date): Promise<NowResponse> {
  const [snapshot, stations, source] = await Promise.all([
    db.collection<SnapshotDoc>("snapshots").findOne({}, { sort: { at: -1 } }),
    db
      .collection<StationDoc>("stations")
      .find({ lastAt: { $gte: new Date(now.getTime() - KEEP_SILENT_MS) } })
      .toArray(),
    db.collection<SourceDoc>("sources").findOne({ _id: "rain" }),
  ]);
  const readings = new Map(snapshot?.readings.map((r) => [r.id, r]));
  return {
    generatedAt: now.toISOString(),
    snapshotAt: snapshot?.at.toISOString() ?? null,
    stations: stations.map(
      ({ _id, lastAt, brokenAt: _brokenAt, ...station }) => {
        const r = readings.get(_id);
        return {
          id: _id,
          ...station,
          lastAt: lastAt.toISOString(),
          h1: r?.h1 ?? null,
          h6: r?.h6 ?? null,
          h24: r?.h24 ?? null,
        };
      },
    ),
    sources: [
      {
        id: "rain",
        lastSuccessAt: source?.lastSuccessAt?.toISOString() ?? null,
        failing: Boolean(source?.lastError),
      },
    ],
  };
}
