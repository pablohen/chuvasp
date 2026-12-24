import type { Flood } from "~/features/rain/schemas";
import type { FloodDoc } from "./collect.server";

/**
 * A stored flood is current when the last successful read of its day listed
 * it; CGE has removed the others. Read the days before the floods: with >=, a
 * collection running meanwhile can't make every flood vanish for a moment.
 */
export const isCurrent = (flood: Pick<FloodDoc, "lastSeenAt">, readAt: Date) =>
  flood.lastSeenAt >= readAt;

/** The same, as a MongoDB filter for one day. */
export const currentFloods = (day: string, readAt: Date) => ({
  day,
  lastSeenAt: { $gte: readAt },
});

/** A stored flood, as the APIs return it. */
export const toFlood = ({
  _id,
  startsAt,
  endsAt,
  lastSeenAt: _seen,
  ...rest
}: FloodDoc): Flood => ({
  id: _id,
  ...rest,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt?.toISOString() ?? null,
});
