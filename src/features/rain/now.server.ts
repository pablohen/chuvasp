import type { Db } from "mongodb";
import { cityNamed, isMetro } from "~/features/area/cities";
import { loadFloods } from "~/features/floods/collect.server";
import type { LevelDoc } from "~/features/levels/collect.server";
import { loadWarnings } from "~/features/warnings/collect.server";
import { shareRead } from "~/lib/share-read.server";
import type { SnapshotDoc, SourceDoc, StationDoc } from "./collect.server";
import type { NowResponse, SourceStatus } from "./schemas";

/** Silent stations stay on the map this long after their last reading. */
const KEEP_SILENT_MS = 7 * 24 * 3600_000;

const statusOf = (source: SourceDoc | undefined): SourceStatus => ({
  lastSuccessAt: source?.lastSuccessAt?.toISOString() ?? null,
  failing: Boolean(source?.lastError),
});

/**
 * "metro" is for tabs opened before 2026-12-24's release: they say that
 * everything is in Greater São Paulo, and know only its city codes.
 */
export type NowArea = "metro" | "state";

/** Everything the map shows, for GET /api/now. */
export async function buildNow(
  db: Db,
  now: Date,
  area: NowArea,
): Promise<NowResponse> {
  const recent = { lastAt: { $gte: new Date(now.getTime() - KEEP_SILENT_MS) } };
  const [snapshot, stations, levels, warnings, floods, sourceDocs] =
    await Promise.all([
      db.collection<SnapshotDoc>("snapshots").findOne({}, { sort: { at: -1 } }),
      db.collection<StationDoc>("stations").find(recent).toArray(),
      db.collection<LevelDoc>("levels").find(recent).toArray(),
      loadWarnings(db),
      loadFloods(db, now),
      db.collection<SourceDoc>("sources").find().toArray(),
    ]);
  const readings = new Map(snapshot?.readings.map((r) => [r.id, r]));
  const sources = new Map(sourceDocs.map((s) => [s._id, s]));
  const isShown = ({ city }: { city: string }) =>
    area === "state" || isMetro(cityNamed(city)?.code ?? "");
  return {
    generatedAt: now.toISOString(),
    snapshotAt: snapshot?.at.toISOString() ?? null,
    stations: stations
      .filter(isShown)
      .map(({ _id, lastAt, brokenAt: _b, early: _e, ...station }) => {
        const r = readings.get(_id);
        return {
          id: _id,
          ...station,
          lastAt: lastAt.toISOString(),
          h1: r?.h1 ?? null,
          h6: r?.h6 ?? null,
          h24: r?.h24 ?? null,
        };
      }),
    sources: [{ id: "rain", ...statusOf(sources.get("rain")) }],
    levels: {
      status: statusOf(sources.get("levels")),
      stations: levels.filter(isShown).map(({ _id, lastAt, ...level }) => ({
        id: _id,
        ...level,
        lastAt: lastAt.toISOString(),
      })),
    },
    warnings: {
      ...warnings,
      items:
        area === "state"
          ? warnings.items
          : warnings.items
              .map((w) => ({ ...w, cities: w.cities.filter(isMetro) }))
              .filter((w) => w.cities.length > 0),
    },
    floods,
  };
}

/** The whole state's, shared by the requests of 60 s: never change it. */
export const loadState = shareRead((db, now) => buildNow(db, now, "state"));
