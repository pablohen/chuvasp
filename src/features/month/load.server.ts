import type { Db } from "mongodb";
import type { RainMonth } from "../city/schemas";
import { dayOf } from "../floods/days";
import type { RainMonthDoc } from "./collect.server";
import { usualAt } from "./normals.server";

/** The share of its days that the last month needs, at one station at least. */
const MIN_SHARE = 0.9;

/**
 * This month and the last one at these stations, or undefined when nothing was
 * stored for them.
 */
export async function loadMonths(
  db: Db,
  stations: { id: string; lat: number; lon: number }[],
  now: Date,
): Promise<RainMonth[] | undefined> {
  const today = dayOf(now);
  const [year, month] = today.split("-").map(Number) as [number, number];
  const elapsed = Number(today.slice(8)) - 1;
  // Day 0 is the last day of the month before.
  const lastEnd = new Date(Date.UTC(year, month - 1, 0));
  const periods = [
    {
      month: today.slice(0, 7),
      elapsed,
      length: new Date(Date.UTC(year, month, 0)).getUTCDate(),
    },
    {
      month: lastEnd.toISOString().slice(0, 7),
      elapsed: lastEnd.getUTCDate(),
      length: lastEnd.getUTCDate(),
    },
  ];
  const docs = await db
    .collection<RainMonthDoc>("rainMonths")
    .find({ _id: { $in: periods.map((p) => p.month) } })
    .toArray();

  const months = periods.flatMap((period): RainMonth[] => {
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
    const enough = isOver ? MIN_SHARE * period.length : 1;
    if (!found.some((s) => s.days >= enough)) return [];
    return [{ ...period, until, stations: found }];
  });
  return months.length > 0 ? months : undefined;
}
