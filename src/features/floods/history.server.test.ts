import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import type { FloodDayDoc, FloodDoc } from "./collect.server";
import { loadFloodDay, loadFloodHistory } from "./history.server";
import { type FloodRainDoc, RAIN_VERSION } from "./rain.server";
import {
  FloodDayResponseSchema,
  FloodHistoryResponseSchema,
} from "./history-schemas";

/** 23:30 on 2026-12-23 in Brasília, already the 24th in UTC. */
const NOW = new Date("2026-12-24T02:30:00Z");
const READ = new Date("2026-12-24T02:00:00Z");

let made = 0;
/** A flood that started at noon on its day and was listed by the last read. */
const flood = (
  day: string,
  street: string,
  more: Partial<FloodDoc> = {},
): FloodDoc => ({
  _id: `${day}|${street}|${made++}`,
  day,
  zone: "Zona Norte",
  district: "Casa Verde",
  street,
  direction: null,
  reference: null,
  startsAt: new Date(`${day}T12:00:00-03:00`),
  endsAt: new Date(`${day}T13:00:00-03:00`),
  open: false,
  passable: true,
  place: { precision: "none" },
  lastSeenAt: READ,
  ...more,
});

const day = (_id: string, readAt: Date | null = READ): FloodDayDoc => ({
  _id,
  readAt,
  count: 0,
  placeVersion: 1,
  failedAt: null,
});

describe.skipIf(!process.env.MONGODB_TEST_URI)("flood history", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  async function store(floods: FloodDoc[], days?: FloodDayDoc[]) {
    await db
      .collection<FloodDayDoc>("floodDays")
      .insertMany(
        days ?? [...new Set(floods.map((f) => f.day))].map((d) => day(d)),
      );
    if (floods.length > 0)
      await db.collection<FloodDoc>("floods").insertMany(floods);
  }
  const history = async () =>
    FloodHistoryResponseSchema.parse(await loadFloodHistory(db, NOW));

  it("is empty, with nothing read, before the first run", async () => {
    expect(await history()).toEqual({
      days: [],
      streets: [],
      coverage: {
        from: "2025-01-01",
        to: "2026-12-23",
        read: 0,
        total: 722,
      },
    });
  });

  it("lists the days with floods, newest first, without removed ones", async () => {
    const gone = { lastSeenAt: new Date(READ.getTime() - 1) };
    await store(
      [
        flood("2025-03-01", "R A"),
        flood("2026-12-16", "R A"),
        flood("2026-12-16", "R B"),
        flood("2026-12-16", "R REMOVED", gone),
        // Its day's only flood was removed.
        flood("2026-12-17", "R REMOVED", gone),
      ],
      [
        day("2025-03-01"),
        day("2026-12-16"),
        day("2026-12-17"),
        day("2026-12-18"), // Dry.
      ],
    );
    const { days, streets } = await history();
    expect(days).toEqual([
      { day: "2026-12-16", count: 2 },
      { day: "2025-03-01", count: 1 },
    ]);
    expect(streets.map((s) => [s.street, s.floods])).toEqual([
      ["R A", 2],
      ["R B", 1],
    ]);
  });

  it("counts the days read, of all from 2025-01-01 to today", async () => {
    await store(
      [],
      [
        day("2024-12-31"), // Out of range.
        day("2025-01-01"),
        day("2026-12-10", null), // Only failed reads.
        day("2026-12-23"),
      ],
    );
    expect((await history()).coverage).toEqual({
      from: "2025-01-01",
      to: "2026-12-23",
      read: 2,
      total: 722,
    });
  });

  it("groups a street's spellings, with the latest one as CGE wrote it", async () => {
    await store([
      // The latest first, so that the order they come in can't choose it.
      flood("2026-12-16", "AV. BRAZ LEME (CASA VERDE)"),
      flood("2026-12-16", "AV BRAZ LEME", {
        startsAt: new Date("2026-12-16T08:00:00-03:00"),
      }),
      flood("2026-12-01", "AVENIDA BRAZ LEME"),
    ]);
    expect((await history()).streets).toEqual([
      {
        street: "AV. BRAZ LEME",
        district: "Casa Verde",
        days: 2,
        floods: 3,
      },
    ]);
  });

  it("keeps apart a rua, an avenida and another district's street", async () => {
    await store([
      flood("2026-12-16", "R BRAZ LEME"),
      flood("2026-12-16", "AV BRAZ LEME"),
      flood("2026-12-16", "AV BRAZ LEME", { district: "Santana" }),
    ]);
    expect(
      (await history()).streets.map((s) => [s.street, s.district, s.floods]),
    ).toEqual([
      ["AV BRAZ LEME", "Casa Verde", 1],
      ["AV BRAZ LEME", "Santana", 1],
      ["R BRAZ LEME", "Casa Verde", 1],
    ]);
  });

  it("ranks by days, then floods, then name, and stops at 20", async () => {
    const on = (name: string, ...days: string[]) =>
      days.map((d) => flood(`2026-12-${d}`, name));
    await store([
      ...on("R TWICE IN A DAY", "01", "01", "01"),
      ...on("R TWO DAYS", "01", "02"),
      ...on("R TWO DAYS BUSIER", "01", "02", "02"),
      // Twenty more, of one flood each.
      ...Array.from({ length: 20 }, (_, i) =>
        flood("2026-12-03", `R Z${String(19 - i).padStart(2, "0")}`),
      ),
    ]);
    const { streets } = await history();
    expect(streets).toHaveLength(20);
    expect(
      streets.slice(0, 4).map((s) => [s.street, s.days, s.floods]),
    ).toEqual([
      ["R TWO DAYS BUSIER", 2, 3],
      ["R TWO DAYS", 2, 2],
      ["R TWICE IN A DAY", 1, 3],
      ["R Z00", 1, 1],
    ]);
    expect(streets.at(-1)?.street).toBe("R Z16");
  });

  it("returns a day's current floods, earliest first", async () => {
    await store([
      flood("2026-12-16", "R LATE"),
      flood("2026-12-16", "R OPEN", {
        startsAt: new Date("2026-12-16T09:00:00-03:00"),
        endsAt: null,
        open: true,
        place: { precision: "intersection", at: [-46.66, -23.5] },
      }),
      flood("2026-12-16", "R REMOVED", {
        lastSeenAt: new Date(READ.getTime() - 1),
      }),
      flood("2026-12-15", "R OTHER DAY"),
    ]);
    const found = FloodDayResponseSchema.parse(
      await loadFloodDay(db, "2026-12-16", NOW),
    );
    expect(found.readAt).toBe(READ.toISOString());
    expect(found.items.map((f) => f.street)).toEqual(["R OPEN", "R LATE"]);
    expect(found.items[0]).toEqual({
      id: expect.any(String),
      day: "2026-12-16",
      zone: "Zona Norte",
      district: "Casa Verde",
      street: "R OPEN",
      direction: null,
      reference: null,
      startsAt: "2026-12-16T12:00:00.000Z",
      endsAt: null,
      open: true,
      passable: true,
      place: { precision: "intersection", at: [-46.66, -23.5] },
    });
  });

  it("counts yesterday's open floods, for today only", async () => {
    const open = { open: true, endsAt: null };
    await store([
      flood("2026-12-22", "R OPEN", open),
      flood("2026-12-22", "R ENDED"),
      flood("2026-12-22", "R REMOVED", {
        ...open,
        lastSeenAt: new Date(READ.getTime() - 1),
      }),
      flood("2026-12-21", "R OLDER", open),
    ]);
    const count = async (d: string) =>
      FloodDayResponseSchema.parse(await loadFloodDay(db, d, NOW)).openBefore;
    // Today hasn't been read, but yesterday has.
    expect(await count("2026-12-23")).toBe(1);
    expect(await count("2026-12-22")).toBeUndefined();
  });

  it("says a day wasn't read, and shows nothing for it", async () => {
    // A run that stopped after the floods, before their day.
    await store(
      [flood("2026-12-16", "R A")],
      [day("2026-12-15"), day("2026-12-14", null)],
    );
    for (const unread of ["2026-12-16", "2026-12-14", "2026-12-13"])
      expect(await loadFloodDay(db, unread, NOW)).toEqual({
        day: unread,
        generatedAt: NOW.toISOString(),
        readAt: null,
        items: [],
      });
    expect(await loadFloodDay(db, "2026-12-15", NOW)).toEqual({
      day: "2026-12-15",
      generatedAt: NOW.toISOString(),
      readAt: READ.toISOString(),
      items: [],
    });
  });

  it("adds the rain only when worked out for these floods, by the current rules", async () => {
    const wet = flood("2026-12-16", "R DR. A");
    await store([wet]);
    const rain = {
      [wet._id]: {
        station: "Estação A",
        km: 0.6234,
        from: "2026-12-16T13:00:00.000Z",
        to: "2026-12-16T16:00:00.000Z",
        mm: 50,
      },
    };
    const docs = db.collection<FloodRainDoc>("floodRain");
    const doc = { version: RAIN_VERSION, failedAt: null, items: rain };
    const found = async () =>
      FloodDayResponseSchema.parse(await loadFloodDay(db, "2026-12-16", NOW))
        .rain;
    expect(await found()).toBeUndefined();
    await docs.insertOne({ _id: "2026-12-16", floodsReadAt: READ, ...doc });
    expect(await found()).toEqual(rain);
    const setVersion = (version: number) =>
      docs.updateOne({ _id: "2026-12-16" }, { $set: { version } });
    await setVersion(RAIN_VERSION - 1);
    expect(await found()).toBeUndefined();
    await setVersion(RAIN_VERSION);
    for (const floodsReadAt of [null, new Date(READ.getTime() - 1)]) {
      await docs.updateOne({ _id: "2026-12-16" }, { $set: { floodsReadAt } });
      expect(await found()).toBeUndefined();
    }
  });
});
