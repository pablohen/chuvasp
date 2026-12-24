import type { Db } from "mongodb";
import type { FloodDayDoc, FloodDoc } from "./collect.server";
import { isShown } from "./active";
import { DAY_MS, dayOf, FIRST_DAY } from "./days";
import type { FloodDayResponse, FloodHistoryResponse } from "./history-schemas";
import { normalizeStreet } from "./names";
import { type FloodRainDoc, RAIN_VERSION } from "./rain.server";
import { currentFloods, isCurrent, toFlood } from "./stored.server";

const TOP_STREETS = 20;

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
 * The history since 2025, for GET /api/floods. See `isCurrent` for which
 * floods count and why days are read first.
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
    return read !== undefined && isCurrent(flood, read);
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

/** How many of yesterday's floods are still shown on the map. */
async function countOpenBefore(db: Db, now: Date): Promise<number> {
  const yesterday = dayOf(now.getTime() - DAY_MS);
  const read = await db
    .collection<FloodDayDoc>("floodDays")
    .findOne({ _id: yesterday });
  if (!read?.readAt) return 0;
  const docs = await db
    .collection<FloodDoc>("floods")
    .find({ ...currentFloods(yesterday, read.readAt), open: true })
    .toArray();
  return docs.filter((doc) => isShown(toFlood(doc), now.getTime())).length;
}

/** One day's floods, for GET /api/floods/:day. */
export async function loadFloodDay(
  db: Db,
  day: string,
  now: Date,
): Promise<FloodDayResponse> {
  const base = {
    day,
    generatedAt: now.toISOString(),
    ...(day === dayOf(now) && { openBefore: await countOpenBefore(db, now) }),
  };
  const read = await db
    .collection<FloodDayDoc>("floodDays")
    .findOne({ _id: day });
  if (!read?.readAt) return { ...base, readAt: null, items: [] };
  const [docs, rain] = await Promise.all([
    db
      .collection<FloodDoc>("floods")
      .find(currentFloods(day, read.readAt))
      .sort({ startsAt: 1, street: 1, _id: 1 })
      .toArray(),
    db.collection<FloodRainDoc>("floodRain").findOne({ _id: day }),
  ]);
  return {
    ...base,
    readAt: read.readAt.toISOString(),
    items: docs.map(toFlood),
    // Worked out for another read, it may be about other places or times; by
    // older rules, it may be wrong.
    ...(rain?.floodsReadAt?.getTime() === read.readAt.getTime() &&
      rain.version >= RAIN_VERSION && { rain: rain.items }),
  };
}
