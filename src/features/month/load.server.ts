import type { Db } from "mongodb";
import { shareRead } from "~/lib/share-read.server";
import type { RainMonth } from "../city/schemas";
import { dayOf } from "../floods/days";
import type { RainMonthDoc } from "./collect.server";
import { usualAt } from "./normals.server";

/** The share of its days that the last month needs, at one station at least. */
const MIN_SHARE = 0.9;

/** This month (in Brasília) and the last one, with how many days are over. */
function periodsAt(now: Date) {
  const today = dayOf(now);
  const [year, month] = today.split("-").map(Number) as [number, number];
  // Day 0 is the last day of the month before.
  const lastEnd = new Date(Date.UTC(year, month - 1, 0));
  return [
    {
      month: today.slice(0, 7),
      elapsed: Number(today.slice(8)) - 1,
      length: new Date(Date.UTC(year, month, 0)).getUTCDate(),
    },
    {
      month: lastEnd.toISOString().slice(0, 7),
      elapsed: lastEnd.getUTCDate(),
      length: lastEnd.getUTCDate(),
    },
  ];
}

/** Both months at every station: one copy serves every city. */
const readMonths = shareRead((db, now) =>
  db
    .collection<RainMonthDoc>("rainMonths")
    .find({ _id: { $in: periodsAt(now).map((p) => p.month) } })
    .toArray(),
);

/**
 * This month and the last one at these stations, or undefined when there is
 * neither. This month stays even without data at any of them: the page says so.
 */
export async function loadMonths(
  db: Db,
  stations: { id: string; lat: number; lon: number }[],
  now: Date,
): Promise<RainMonth[] | undefined> {
  if (stations.length === 0) return undefined;
  const docs = await readMonths(db, now);

  const months = periodsAt(now).flatMap((period): RainMonth[] => {
    const doc = docs.find((d) => d._id === period.month);
    const until = doc?.days.at(-1);
    if (!doc || !until || period.elapsed === 0) return [];
    const totals = new Map(doc.stations.map((s) => [s.id, s]));
    const found = stations.flatMap((station) => {
      const total = totals.get(station.id);
      if (!total) return [];
      const usual = usualAt(station, Number(period.month.slice(5)));
      return {
        id: total.id,
        mm: total.mm,
        days: total.days,
        usual: usual?.mm ?? null,
        rough: usual?.rough ?? false,
        suspect: total.suspect,
      };
    });
    const isOver = period.elapsed === period.length;
    if (isOver && !found.some((s) => s.days >= MIN_SHARE * period.length))
      return [];
    return [{ ...period, until, stations: found }];
  });
  return months.length > 0 ? months : undefined;
}
