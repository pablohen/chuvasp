import type { Db } from "mongodb";
import type { HistoryResponse } from "~/features/rain/schemas";
import { IN_METRES } from "~/features/levels/units";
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
      .collection<{ _id: string }>(collection)
      .findOne({ _id: id }, { projection: { _id: 1 } });
  const [rain, level] = await Promise.all([known("stations"), known("levels")]);
  if (!rain && !level) return null;
  const kind = rain ? "rain" : "level";
  const raw = await fetchJson(historyUrl(id, now), "SIBH history", fetcher);
  const scale = IN_METRES.has(id) ? 100 : 1;
  return { id, kind, points: parseHistory(raw, kind, now, scale) };
}
