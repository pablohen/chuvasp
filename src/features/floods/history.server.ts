import type { Db } from "mongodb";
import { z } from "zod";
import type { Flood } from "~/features/rain/schemas";
import type { FloodDayDoc, FloodDoc } from "./collect.server";
import type { FloodDayResponse, FloodHistoryResponse } from "./history-schemas";
import { normalizeStreet } from "./names";

const FIRST_DAY = "2025-01-01";
const TOP_STREETS = 20;
const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

/** The day in Brasília, UTC−3 all year since 2019. */
const dayOf = (at: Date) =>
  new Date(at.getTime() - 3 * HOUR_MS).toISOString().slice(0, 10);

/** Whether `day` is a real date from 2025-01-01 to today. */
export const isHistoryDay = (day: string, now: Date) =>
  z.iso.date().safeParse(day).success && day >= FIRST_DAY && day <= dayOf(now);

/** Today and yesterday: the collection may still change their floods. */
export const isUnsettled = (day: string, now: Date) =>
  day >= dayOf(new Date(now.getTime() - DAY_MS));

type Listed = Pick<
  FloodDoc,
  "day" | "district" | "street" | "startsAt" | "lastSeenAt"
>;

type Ranked = {
  district: string;
  /** As CGE wrote it in the latest flood. */
  street: string;
  latest: Date;
  days: Set<string>;
  floods: number;
};

/** The streets flooded on the most days, however CGE spelt them. */
function rank(floods: Listed[]): FloodHistoryResponse["streets"] {
  // CGE repeats its spellings, so each is normalised only once.
  const names = new Map<string, string>();
  const nameOf = (street: string) => {
    let name = names.get(street);
    if (name === undefined) {
      const { type, key } = normalizeStreet(street);
      name = `${type}|${key}`;
      names.set(street, name);
    }
    return name;
  };
  const streets = new Map<string, Ranked>();
  for (const { day, district, street, startsAt } of floods) {
    const id = `${nameOf(street)}|${district}`;
    let found = streets.get(id);
    if (!found) {
      found = {
        district,
        street,
        latest: startsAt,
        days: new Set(),
        floods: 0,
      };
      streets.set(id, found);
    } else if (startsAt > found.latest) {
      found.street = street;
      found.latest = startsAt;
    }
    found.days.add(day);
    found.floods++;
  }
  return [...streets.values()]
    .map(({ district, street, days, floods }) => ({
      // Without a trailing "(BAIRRO)": the district is told apart.
      street: street.replace(/\s*\([^()]*\)\s*$/, ""),
      district,
      days: days.size,
      floods,
    }))
    .sort(
      (a, b) =>
        b.days - a.days ||
        b.floods - a.floods ||
        a.street.localeCompare(b.street, "pt-BR") ||
        a.district.localeCompare(b.district, "pt-BR"),
    )
    .slice(0, TOP_STREETS);
}

/**
 * The history since 2025, for GET /api/floods. As in `loadFloods`, a flood
 * counts when the last successful read of its day listed it, and days are
 * read first, so a collection running meanwhile can't make floods vanish.
 */
export async function loadFloodHistory(
  db: Db,
  now: Date,
): Promise<FloodHistoryResponse> {
  const to = dayOf(now);
  const range = { $gte: FIRST_DAY, $lte: to };
  const days = await db
    .collection<FloodDayDoc>("floodDays")
    .find({ _id: range }, { projection: { readAt: 1 } })
    .toArray();
  const readAt = new Map(
    days.flatMap((d) => (d.readAt ? [[d._id, d.readAt] as const] : [])),
  );
  // Grouped here: MongoDB can't normalise the names.
  const listed = await db
    .collection<FloodDoc>("floods")
    .find<Listed>(
      { day: range },
      {
        projection: {
          _id: 0,
          day: 1,
          district: 1,
          street: 1,
          startsAt: 1,
          lastSeenAt: 1,
        },
        batchSize: 20_000,
      },
    )
    .toArray();
  const current = listed.filter((flood) => {
    const read = readAt.get(flood.day);
    return read !== undefined && flood.lastSeenAt >= read;
  });
  const counts = new Map<string, number>();
  for (const { day } of current) counts.set(day, (counts.get(day) ?? 0) + 1);
  return {
    days: [...counts]
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => b.day.localeCompare(a.day)),
    streets: rank(current),
    coverage: {
      from: FIRST_DAY,
      to,
      read: readAt.size,
      total: (Date.parse(to) - Date.parse(FIRST_DAY)) / DAY_MS + 1,
    },
  };
}

/** One day's floods, for GET /api/floods/:day. */
export async function loadFloodDay(
  db: Db,
  day: string,
): Promise<FloodDayResponse> {
  const read = await db
    .collection<FloodDayDoc>("floodDays")
    .findOne({ _id: day });
  if (!read?.readAt) return { day, readAt: null, items: [] };
  const docs = await db
    .collection<FloodDoc>("floods")
    .find({ day, lastSeenAt: { $gte: read.readAt } })
    .sort({ startsAt: 1, street: 1, _id: 1 })
    .toArray();
  return {
    day,
    readAt: read.readAt.toISOString(),
    items: docs.map(
      ({ _id, startsAt, endsAt, lastSeenAt: _seen, ...rest }): Flood => ({
        id: _id,
        ...rest,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt?.toISOString() ?? null,
      }),
    ),
  };
}
