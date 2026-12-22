import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import type { SnapshotDoc, SourceDoc, StationDoc } from "./collect.server";
import { buildNow } from "./now.server";
import { NowResponseSchema } from "./schemas";

const NOW = new Date("2026-12-22T21:10:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe.skipIf(!process.env.MONGODB_TEST_URI)("buildNow", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const station = (_id: string, lastAt: Date): StationDoc => ({
    _id,
    name: _id,
    owner: "SAISP",
    city: "São Paulo",
    lat: -23.5,
    lon: -46.6,
    gap: 10,
    lastAt,
  });
  async function seed() {
    await db
      .collection<StationDoc>("stations")
      .insertMany([
        station("live", NOW),
        station("quiet", daysAgo(3)),
        station("gone", daysAgo(8)),
      ]);
    await db.collection<SnapshotDoc>("snapshots").insertMany([
      {
        _id: "old",
        at: daysAgo(1),
        readings: [{ id: "live", h1: 9, h6: 9, h24: 9 }],
      },
      {
        _id: "new",
        at: NOW,
        readings: [{ id: "live", h1: 0, h6: 2, h24: 3 }],
      },
    ]);
  }

  it("answers before the first collection", async () => {
    expect(await buildNow(db, NOW)).toEqual({
      generatedAt: NOW.toISOString(),
      snapshotAt: null,
      stations: [],
      sources: [{ id: "rain", lastSuccessAt: null, failing: false }],
    });
  });

  it("joins stations with the newest snapshot", async () => {
    await seed();
    const now = NowResponseSchema.parse(await buildNow(db, NOW));
    expect(now.snapshotAt).toBe(NOW.toISOString());
    expect(now.stations.find((s) => s.id === "live")).toMatchObject({
      h1: 0,
      h6: 2,
      h24: 3,
    });
  });

  it("keeps recently silent stations, without readings", async () => {
    await seed();
    const { stations } = await buildNow(db, NOW);
    expect(stations.map((s) => s.id).sort()).toEqual(["live", "quiet"]);
    expect(stations.find((s) => s.id === "quiet")).toMatchObject({
      h1: null,
      h6: null,
      h24: null,
    });
  });

  it("reports a failing source and still returns the last snapshot", async () => {
    await seed();
    await db.collection<SourceDoc>("sources").insertOne({
      _id: "rain",
      lastAttemptAt: NOW,
      lastSuccessAt: daysAgo(1),
      lastError: "SIBH 1 h: HTTP 500",
    });
    const now = await buildNow(db, NOW);
    expect(now.sources).toEqual([
      {
        id: "rain",
        lastSuccessAt: daysAgo(1).toISOString(),
        failing: true,
      },
    ]);
    expect(now.stations).toHaveLength(2);
  });
});
