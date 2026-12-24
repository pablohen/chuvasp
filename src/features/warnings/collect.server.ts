import type { Db } from "mongodb";
import { recordSource, type SourceDoc } from "~/features/rain/collect.server";
import type { NowResponse, SourceStatus } from "~/features/rain/schemas";
import { fetchJson } from "~/lib/fetch-json.server";
import { CEMADEN_URL, parseCemaden } from "./cemaden";
import { INMET_URL, parseInmet } from "./inmet";
import type { ParsedWarning } from "./parsed";

/** Kept forever; see `loadWarnings` for which ones are current. */
export type WarningDoc = Omit<ParsedWarning, "id"> & {
  _id: string;
  firstSeenAt: Date;
  /** The last successful read that listed it. */
  lastSeenAt: Date;
};

async function collectSource(
  db: Db,
  id: ParsedWarning["source"],
  now: Date,
  read: () => Promise<ParsedWarning[]>,
): Promise<{ ok: boolean }> {
  let warnings: ParsedWarning[];
  try {
    warnings = await read();
  } catch (err) {
    console.error(`${id} collection failed:`, err);
    await recordSource(db, id, now, err);
    return { ok: false };
  }
  if (warnings.length > 0)
    await db.collection<WarningDoc>("warnings").bulkWrite(
      warnings.map(({ id: _id, ...warning }) => ({
        updateOne: {
          filter: { _id },
          update: {
            $set: warning,
            // Overlapping runs may finish out of order.
            $max: { lastSeenAt: now },
            $setOnInsert: { firstSeenAt: now },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  // Last: `loadWarnings` relies on the warnings being written first.
  await recordSource(db, id, now, null, { statewide: true });
  return { ok: true };
}

/**
 * Reads INMET and CEMADEN, each on its own: one failing keeps its last list
 * and doesn't affect the other. Database errors are thrown.
 */
export async function collectWarnings(
  db: Db,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<{ inmet: { ok: boolean }; cemaden: { ok: boolean } }> {
  const [inmet, cemaden] = await Promise.all([
    collectSource(db, "inmet", now, async () =>
      parseInmet(await fetchJson(INMET_URL, "INMET", fetcher)),
    ),
    collectSource(db, "cemaden", now, async () =>
      parseCemaden(await fetchJson(CEMADEN_URL, "CEMADEN", fetcher), now),
    ),
  ]);
  return { inmet, cemaden };
}

/**
 * Current warnings and their sources, for GET /api/now. A warning is current
 * when its source's last successful read listed it. Statuses are read first
 * and compared with >=, so a collection running meanwhile can't make every
 * warning vanish for a moment.
 */
export async function loadWarnings(
  db: Db,
): Promise<NonNullable<NowResponse["warnings"]>> {
  const sources = await db
    .collection<SourceDoc>("sources")
    .find({ _id: { $in: ["inmet", "cemaden"] } })
    .toArray();
  const status = (id: ParsedWarning["source"]): SourceStatus => {
    const source = sources.find((s) => s._id === id);
    return {
      lastSuccessAt: source?.lastSuccessAt?.toISOString() ?? null,
      failing: Boolean(source?.lastError),
    };
  };
  const current = sources.flatMap(({ _id, lastSuccessAt }) =>
    lastSuccessAt && (_id === "inmet" || _id === "cemaden")
      ? [{ source: _id, lastSeenAt: { $gte: lastSuccessAt } }]
      : [],
  );
  const docs =
    current.length > 0
      ? await db
          .collection<WarningDoc>("warnings")
          .find({ $or: current })
          .toArray()
      : [];
  return {
    inmet: status("inmet"),
    cemaden: status("cemaden"),
    statewide: (["inmet", "cemaden"] as const).every((id) => {
      const source = sources.find((s) => s._id === id);
      return (
        source?.lastSuccessAt &&
        source.stateAt &&
        source.stateAt >= source.lastSuccessAt
      );
    }),
    items: docs.map(
      ({ _id, startsAt, endsAt, firstSeenAt, lastSeenAt: _seen, ...rest }) => ({
        id: _id,
        ...rest,
        startsAt: startsAt?.toISOString() ?? null,
        endsAt: endsAt?.toISOString() ?? null,
        firstSeenAt: firstSeenAt.toISOString(),
      }),
    ),
  };
}
