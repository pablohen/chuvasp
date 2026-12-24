import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import type { StationDoc } from "../rain/collect.server";
import type { FloodDayDoc, FloodDoc } from "./collect.server";
import { HOUR_MS } from "./days";
import {
  collectFloodRain,
  type FloodRainDoc,
  RAIN_VERSION,
} from "./rain.server";

/** Noon in Brasília on the 24th. */
const NOW = new Date("2026-12-24T15:00:00Z");
const later = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);
const READ = new Date("2026-12-23T15:00:00Z");
const DAY = "2026-12-16";
const KM = 1 / 111.195;

const station = (_id: string, lat: number, owner = "SAISP"): StationDoc => ({
  _id,
  name: `Estação ${_id}`,
  owner,
  city: "São Paulo",
  lat,
  lon: -46.6,
  gap: 60,
  lastAt: NOW,
});
const flood = (
  day: string,
  street: string,
  place: FloodDoc["place"] = { precision: "intersection", at: [-46.6, -23.5] },
): FloodDoc => ({
  _id: `${day}|${street}`,
  day,
  zone: "Zona Norte",
  district: "Casa Verde",
  street,
  direction: null,
  reference: null,
  startsAt: new Date(`${day}T12:00:00-03:00`),
  endsAt: null,
  open: false,
  passable: false,
  place,
  lastSeenAt: READ,
});
const floodDay = (
  _id: string,
  readAt: Date | null = READ,
  count = 1,
): FloodDayDoc => ({ _id, readAt, count, placeVersion: 1, failedAt: null });

const hourly = (id: string, date: string, mm: number) => ({
  station_prefix_id: id,
  date: date.slice(0, 16).replaceAll("-", "/").replace("T", " "),
  value: mm,
});

type Ask = { ids: string[]; from: string; to: string };

/** Answers with 1 mm an hour at every gauge asked for, or with `mmOf` it. */
function sibh(
  asked: Ask[] = [],
  mmOf: (id: string) => number | null = () => 1,
) {
  return (async (url: string) => {
    const query = new URL(url).searchParams;
    const ids = query.getAll("station_prefix_ids[]");
    const from = query.get("start_date") ?? "";
    const to = query.get("end_date") ?? "";
    asked.push({ ids, from, to });
    const measurements = [];
    for (let at = Date.parse(from); at <= Date.parse(to); at += HOUR_MS)
      for (const id of ids) {
        const mm = mmOf(id);
        if (mm !== null)
          measurements.push(hourly(id, new Date(at).toISOString(), mm));
      }
    return Response.json({ measurements });
  }) as unknown as typeof fetch;
}
const down = (async () =>
  new Response("", { status: 500 })) as unknown as typeof fetch;

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectFloodRain", () => {
  let db: Db;
  let drop: () => Promise<void>;
  let log: ReturnType<typeof spyOn>;
  beforeEach(async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    ({ db, drop } = await openTestDb());
  });
  afterEach(async () => {
    log.mockRestore();
    await drop();
  });

  const days = () => db.collection<FloodDayDoc>("floodDays");
  const stored = (day = DAY) =>
    db.collection<FloodRainDoc>("floodRain").findOne({ _id: day });
  const store = async (
    floods: FloodDoc[],
    stations = [station("near", -23.5 + KM)],
  ) => {
    const names = [...new Set(floods.map((f) => f.day))];
    await days().insertMany(names.map((d) => floodDay(d)));
    await db.collection<FloodDoc>("floods").insertMany(floods);
    if (stations.length > 0)
      await db.collection<StationDoc>("stations").insertMany(stations);
  };
  /** 25 floods, each beside a gauge of its own. */
  const store25 = () => {
    const lat = (i: number) => -23.5 + i * 10 * KM;
    const all = Array.from({ length: 25 }, (_, i) => i);
    return store(
      all.map((i) =>
        flood(DAY, `R ${i}`, {
          precision: "intersection",
          at: [-46.6, lat(i)],
        }),
      ),
      all.map((i) => station(`${i}`, lat(i))),
    );
  };

  it("stores the rain around each flood's start, by its id", async () => {
    // Names with dots are common, and MongoDB is particular about them.
    await store([flood(DAY, "R DR. A. SILVA"), flood(DAY, "R $B")]);
    expect(await collectFloodRain(db, NOW, sibh())).toEqual({
      ok: true,
      day: DAY,
    });
    const doc = await stored();
    expect(doc).toMatchObject({
      floodsReadAt: READ,
      version: RAIN_VERSION,
      failedAt: null,
    });
    expect(Object.keys(doc?.items ?? {}).sort()).toEqual([
      `${DAY}|R $B`,
      `${DAY}|R DR. A. SILVA`,
    ]);
    expect(doc?.items[`${DAY}|R DR. A. SILVA`]).toEqual({
      station: "Estação near",
      km: expect.closeTo(1, 2),
      from: "2026-12-16T13:00:00.000Z",
      to: "2026-12-16T16:00:00.000Z",
      mm: 3,
    });
  });

  it("asks from 2 hours before the day to 1 hour after it, 10 gauges a request", async () => {
    await store25();
    const asked: Ask[] = [];
    await collectFloodRain(db, NOW, sibh(asked));
    expect(asked.map((a) => a.ids.length)).toEqual([10, 10, 5]);
    expect(new Set(asked.flatMap((a) => a.ids)).size).toBe(25);
    for (const { from, to } of asked)
      expect([from, to]).toEqual([
        "2026-12-16T01:00:00.000Z",
        "2026-12-17T04:00:00.000Z",
      ]);
    expect(Object.keys((await stored())?.items ?? {})).toHaveLength(25);
  });

  it("makes at most 2 requests at a time", async () => {
    await store25();
    const good = sibh();
    let active = 0;
    let peak = 0;
    const slow = (async (url: string) => {
      peak = Math.max(peak, ++active);
      await Bun.sleep(5);
      active--;
      return good(url);
    }) as unknown as typeof fetch;
    expect((await collectFloodRain(db, NOW, slow)).ok).toBe(true);
    expect(peak).toBe(2);
  });

  it("compares the gauges of all the requests before trusting one", async () => {
    // Gauge 24 is stuck, alone with 4 others in the last request.
    await store25();
    const stuck = sibh([], (id) =>
      id === "24" ? 0 : Number(id) < 20 ? 2 : 0.1,
    );
    await collectFloodRain(db, NOW, stuck);
    const items = (await stored())?.items ?? {};
    expect(items[`${DAY}|R 0`]?.mm).toBe(6);
    expect(items[`${DAY}|R 24`]).toBeUndefined();
  });

  it("takes the newest settled day, then the one before", async () => {
    await store(
      ["2026-12-24", "2026-12-23", "2026-12-22", "2026-12-20"].map((d) =>
        flood(d, "R A"),
      ),
    );
    await days().updateOne(
      { _id: "2026-12-23" },
      { $set: { readAt: later(-1) } },
    );
    await days().insertMany([
      floodDay("2026-12-21", READ, 0),
      floodDay("2026-12-19", null),
      // Read before it ended, so CGE is asked again.
      floodDay("2026-12-18", new Date("2026-12-18T20:00:00Z")),
    ]);
    const run = async () => (await collectFloodRain(db, NOW, sibh())).day;
    expect(await run()).toBe("2026-12-22");
    expect(await run()).toBe("2026-12-20");
    const asked: Ask[] = [];
    expect(await collectFloodRain(db, NOW, sibh(asked))).toEqual({
      ok: true,
      day: null,
    });
    expect(asked).toEqual([]);
  });

  it("stores a day whose floods have no place without asking", async () => {
    await store([flood(DAY, "R A", { precision: "none" })], []);
    const asked: Ask[] = [];
    expect(await collectFloodRain(db, NOW, sibh(asked))).toEqual({
      ok: true,
      day: DAY,
    });
    expect(asked).toEqual([]);
    expect(await stored()).toMatchObject({ floodsReadAt: READ, items: {} });
  });

  it("leaves out a flood whose gauges didn't read around it", async () => {
    await store(
      [
        flood(DAY, "R A"),
        flood(DAY, "R FAR", { precision: "intersection", at: [-46.6, -23.9] }),
      ],
      [station("near", -23.5), station("silent", -23.9)],
    );
    const mmOf = (id: string) => (id === "silent" ? null : 0);
    expect((await collectFloodRain(db, NOW, sibh([], mmOf))).ok).toBe(true);
    const items = (await stored())?.items ?? {};
    expect(Object.keys(items)).toEqual([`${DAY}|R A`]);
    expect(items[`${DAY}|R A`]?.mm).toBe(0);
  });

  it("stores a day when one request has no readings", async () => {
    // The last request's gauges, as if they didn't exist yet.
    await store25();
    const mmOf = (id: string) => (Number(id) >= 20 ? null : 1);
    const asked: Ask[] = [];
    expect((await collectFloodRain(db, NOW, sibh(asked, mmOf))).ok).toBe(true);
    expect(asked.at(-1)?.ids).toEqual(["20", "21", "22", "23", "24"]);
    const doc = await stored();
    expect(doc?.failedAt).toBeNull();
    expect(Object.keys(doc?.items ?? {})).toHaveLength(20);
    expect(doc?.items[`${DAY}|R 20`]).toBeUndefined();
  });

  it("fails when every request is empty", async () => {
    await store25();
    const asked: Ask[] = [];
    const empty = sibh(asked, () => null);
    expect((await collectFloodRain(db, NOW, empty)).ok).toBe(false);
    expect(asked).toHaveLength(3);
    expect(await stored()).toMatchObject({ failedAt: NOW, items: {} });
  });

  it("fails when a response is malformed", async () => {
    await store25();
    const good = sibh();
    let calls = 0;
    const strange = (async (url: string) =>
      ++calls === 3
        ? Response.json({ error: "?" })
        : good(url)) as unknown as typeof fetch;
    expect((await collectFloodRain(db, NOW, strange)).ok).toBe(false);
    expect(await stored()).toMatchObject({ failedAt: NOW, items: {} });
  });

  it("fails when no gauge has readings or none is known", async () => {
    await store([flood(DAY, "R A")]);
    expect(
      (
        await collectFloodRain(
          db,
          NOW,
          sibh([], () => null),
        )
      ).ok,
    ).toBe(false);
    expect(await stored()).toMatchObject({ failedAt: NOW, items: {} });

    await db.collection("floodRain").deleteMany({});
    await db.collection("stations").deleteMany({});
    const asked: Ask[] = [];
    expect((await collectFloodRain(db, NOW, sibh(asked))).ok).toBe(false);
    expect(asked).toEqual([]);
    expect(await stored()).toMatchObject({ failedAt: NOW });
  });

  it("fails when every gauge's readings are impossible", async () => {
    await store([flood(DAY, "R A")]);
    const broken = sibh([], () => 999);
    expect((await collectFloodRain(db, NOW, broken)).ok).toBe(false);
    expect(await stored()).toMatchObject({ failedAt: NOW, items: {} });
  });

  it("stores no rain when one request fails, without a second try", async () => {
    await store25();
    const good = sibh();
    let calls = 0;
    const flaky = (async (url: string) =>
      ++calls === 3 ? down(url) : good(url)) as unknown as typeof fetch;
    expect(await collectFloodRain(db, NOW, flaky)).toEqual({
      ok: false,
      day: DAY,
    });
    expect(calls).toBe(3);
    expect(await stored()).toEqual({
      _id: DAY,
      floodsReadAt: null,
      version: 0,
      failedAt: NOW,
      items: {},
    });
    expect(log).toHaveBeenCalled();
  });

  it("starts no request once one has failed", async () => {
    await store25();
    let calls = 0;
    const failing = (async (url: string) => {
      calls++;
      return down(url);
    }) as unknown as typeof fetch;
    await collectFloodRain(db, NOW, failing);
    // It and the one asked with it.
    expect(calls).toBe(2);
  });

  it("waits 24 hours after a failure, reading the next day meanwhile", async () => {
    await store([flood(DAY, "R A"), flood("2026-12-15", "R B")]);
    const dayAt = async (at: Date, fetcher = sibh()) =>
      (await collectFloodRain(db, at, fetcher)).day;
    expect(await dayAt(NOW, down)).toBe(DAY);
    expect(await dayAt(later(1))).toBe("2026-12-15");
    expect(await dayAt(later(23.9))).toBeNull();
    expect(await dayAt(later(24))).toBe(DAY);
    expect(await stored()).toMatchObject({ failedAt: null });
  });

  it("starts no request after 25 seconds, and counts the day as failed", async () => {
    await store25();
    const real = performance.now.bind(performance);
    let skipped = 0;
    const clock = spyOn(performance, "now").mockImplementation(
      () => real() + skipped,
    );
    const asked: Ask[] = [];
    const good = sibh(asked);
    const slow = (async (url: string) => {
      skipped += 12_500;
      return good(url);
    }) as unknown as typeof fetch;
    const result = await collectFloodRain(db, NOW, slow).finally(() =>
      clock.mockRestore(),
    );
    expect(result).toEqual({ ok: false, day: DAY });
    expect(asked).toHaveLength(2);
    expect(await stored()).toMatchObject({ failedAt: NOW, items: {} });
  });

  it("reads a day again after its floods were, or with a new version", async () => {
    await store([flood(DAY, "R A")]);
    const run = async () => (await collectFloodRain(db, NOW, sibh())).day;
    expect(await run()).toBe(DAY);
    expect(await run()).toBeNull();

    const again = later(-1);
    await days().updateOne({ _id: DAY }, { $set: { readAt: again } });
    await db
      .collection<FloodDoc>("floods")
      .updateMany({}, { $set: { lastSeenAt: again } });
    expect(await run()).toBe(DAY);
    expect((await stored())?.floodsReadAt).toEqual(again);
    expect(await run()).toBeNull();

    await db
      .collection<FloodRainDoc>("floodRain")
      .updateOne({ _id: DAY }, { $set: { version: RAIN_VERSION - 1 } });
    expect(await run()).toBe(DAY);
    expect((await stored())?.version).toBe(RAIN_VERSION);
  });

  it("keeps the rain it had when reading it again fails", async () => {
    await store([flood(DAY, "R A")]);
    await collectFloodRain(db, NOW, sibh());
    const before = await stored();
    await db
      .collection<FloodRainDoc>("floodRain")
      .updateOne({ _id: DAY }, { $set: { version: 0 } });
    await collectFloodRain(db, later(1), down);
    expect(await stored()).toEqual({
      ...before!,
      version: 0,
      failedAt: later(1),
    });
  });
});
