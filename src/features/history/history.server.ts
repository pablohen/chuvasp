import type { Db } from "mongodb";
import type { HistoryResponse } from "~/features/rain/schemas";
import { IN_METRES } from "~/features/levels/units";
import type { StationDoc } from "~/features/rain/collect.server";
import { INMET_EARLY_HOURS } from "~/features/rain/sibh";
import { fetchJson } from "~/lib/fetch-json.server";
import { historyUrl, parseHistory } from "./parse";

/**
 * A station's last 24 hours, read from SIBH. Null when we don't know the
 * station: SIBH answers any id, with an empty list. Throws when SIBH fails.
 */
export async function loadHistory(
  db: Db,
  id: string,
  now: Date,
  fetcher: typeof fetch = fetch,
): Promise<HistoryResponse | null> {
  const known = (collection: string) =>
    db
      .collection<Pick<StationDoc, "_id" | "early">>(collection)
      .findOne({ _id: id }, { projection: { early: 1 } });
  const [rain, level] = await Promise.all([known("stations"), known("levels")]);
  if (!rain && !level) return null;
  const kind = rain ? "rain" : "level";
  // Ask for the hours as SIBH stamps them, then move them to their real time.
  const early = rain?.early ? INMET_EARLY_HOURS * 3600_000 : 0;
  const stamped = new Date(now.getTime() - early);
  const raw = await fetchJson(historyUrl(id, stamped), "SIBH history", fetcher);
  const scale = IN_METRES.has(id) ? 100 : 1;
  const points = parseHistory(raw, kind, stamped, scale).map((point) => ({
    ...point,
    at: new Date(Date.parse(point.at) + early).toISOString(),
  }));
  return { id, kind, points };
}
