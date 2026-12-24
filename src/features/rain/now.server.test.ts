import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import type { FloodDayDoc, FloodDoc } from "~/features/floods/collect.server";
import type { LevelDoc } from "~/features/levels/collect.server";
import type { WarningDoc } from "~/features/warnings/collect.server";
import { openTestDb } from "~/lib/test-db";
import type { SnapshotDoc, SourceDoc, StationDoc } from "./collect.server";
import { buildNow } from "./now.server";
import { NowResponseSchema } from "./schemas";

const NOW = new Date("2026-12-22T21:10:00Z");
const NEVER_READ = { lastSuccessAt: null, failing: false };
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
    expect(await buildNow(db, NOW, "state")).toEqual({
      generatedAt: NOW.toISOString(),
      snapshotAt: null,
      stations: [],
      sources: [{ id: "rain", lastSuccessAt: null, failing: false }],
      levels: { status: NEVER_READ, stations: [] },
      warnings: {
        inmet: NEVER_READ,
        cemaden: NEVER_READ,
        statewide: false,
        items: [],
      },
      floods: { status: NEVER_READ, items: [] },
    });
  });

  it("joins stations with the newest snapshot", async () => {
    await seed();
    const now = NowResponseSchema.parse(await buildNow(db, NOW, "state"));
    expect(now.snapshotAt).toBe(NOW.toISOString());
    expect(now.stations.find((s) => s.id === "live")).toMatchObject({
      h1: 0,
      h6: 2,
      h24: 3,
    });
  });

  it("keeps recently silent stations, without readings", async () => {
    await seed();
    const { stations } = await buildNow(db, NOW, "state");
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
    const now = await buildNow(db, NOW, "state");
    expect(now.sources).toEqual([
      {
        id: "rain",
        lastSuccessAt: daysAgo(1).toISOString(),
        failing: true,
      },
    ]);
    expect(now.stations).toHaveLength(2);
  });

  it("returns the levels of the last 7 days", async () => {
    const level = (_id: string, lastAt: Date): LevelDoc => ({
      ...station(_id, lastAt),
      trend: "rising",
      changeCm: 12,
    });
    await db
      .collection<LevelDoc>("levels")
      .insertMany([level("river", NOW), level("gone", daysAgo(8))]);
    await db.collection<SourceDoc>("sources").insertOne({
      _id: "levels",
      lastAttemptAt: NOW,
      lastSuccessAt: NOW,
      lastError: null,
    });
    const now = NowResponseSchema.parse(await buildNow(db, NOW, "state"));
    expect(now.levels?.status).toEqual({
      lastSuccessAt: NOW.toISOString(),
      failing: false,
    });
    expect(now.levels?.stations).toEqual([
      expect.objectContaining({ id: "river", trend: "rising", changeCm: 12 }),
    ]);
    // Tabs opened before this reject any other id.
    expect(now.sources.map((s) => s.id)).toEqual(["rain"]);
  });

  it("returns the day's floods", async () => {
    const flood = (_id: string, lastSeenAt: Date): FloodDoc => ({
      _id,
      day: "2026-12-22",
      zone: "Zona Norte",
      district: "Casa Verde",
      street: "AV NSRA DO O",
      direction: null,
      reference: null,
      startsAt: daysAgo(0.1),
      endsAt: null,
      open: true,
      passable: true,
      place: { precision: "intersection", at: [-46.68, -23.5] },
      lastSeenAt,
    });
    await db
      .collection<FloodDoc>("floods")
      .insertMany([flood("listed", NOW), flood("removed", daysAgo(0.1))]);
    await db.collection<FloodDayDoc>("floodDays").insertOne({
      _id: "2026-12-22",
      readAt: NOW,
      count: 1,
      placeVersion: 1,
      failedAt: null,
    });
    const now = NowResponseSchema.parse(await buildNow(db, NOW, "state"));
    expect(now.floods?.items.map((f) => f.id)).toEqual(["listed"]);
    expect(now.sources.map((s) => s.id)).toEqual(["rain"]);
  });

  describe("warnings", () => {
    const warning = (
      _id: string,
      source: "inmet" | "cemaden",
      lastSeenAt: Date,
    ): WarningDoc => ({
      _id,
      source,
      event: "Tempestade",
      severity: 1,
      severityLabel: "Perigo Potencial",
      cities: ["3550308"],
      startsAt: daysAgo(1),
      endsAt: null,
      firstSeenAt: daysAgo(1),
      lastSeenAt,
      risks: [],
    });
    const source = (
      _id: SourceDoc["_id"],
      lastSuccessAt: Date,
      lastError: string | null = null,
    ): SourceDoc => ({ _id, lastAttemptAt: NOW, lastSuccessAt, lastError });
    const ids = async () => {
      const now = NowResponseSchema.parse(await buildNow(db, NOW, "state"));
      return now.warnings?.items.map((w) => w.id).sort();
    };

    it("drops those missing from the source's last good read", async () => {
      await db
        .collection<WarningDoc>("warnings")
        .insertMany([
          warning("inmet:1", "inmet", NOW),
          warning("inmet:2", "inmet", daysAgo(0.1)),
        ]);
      await db.collection<SourceDoc>("sources").insertOne(source("inmet", NOW));
      expect(await ids()).toEqual(["inmet:1"]);
    });

    it("keeps the last known ones while the source fails", async () => {
      await db
        .collection<WarningDoc>("warnings")
        .insertOne(warning("cemaden:1", "cemaden", daysAgo(0.1)));
      await db
        .collection<SourceDoc>("sources")
        .insertMany([
          source("cemaden", daysAgo(0.1), "Cemaden: HTTP 500"),
          source("inmet", NOW),
        ]);
      const now = await buildNow(db, NOW, "state");
      expect(now.warnings?.cemaden).toEqual({
        lastSuccessAt: daysAgo(0.1).toISOString(),
        failing: true,
      });
      expect(await ids()).toEqual(["cemaden:1"]);
    });
  });

  describe("the area", () => {
    const at = (_id: string, city: string): StationDoc => ({
      ...station(_id, NOW),
      city,
    });
    const warning = (
      _id: string,
      source: "inmet" | "cemaden",
      cities: string[],
    ) =>
      ({
        _id,
        source,
        event: "Tempestade",
        severity: 1,
        severityLabel: "Perigo Potencial",
        cities,
        startsAt: null,
        endsAt: null,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        risks: [],
      }) satisfies WarningDoc;
    beforeEach(async () => {
      await db
        .collection<StationDoc>("stations")
        .insertMany([at("osasco", "Osasco"), at("campinas", "Campinas")]);
      await db.collection<LevelDoc>("levels").insertOne({
        ...at("piracicaba", "Piracicaba"),
        trend: "rising",
        changeCm: 12,
      });
      await db
        .collection<WarningDoc>("warnings")
        .insertMany([
          warning("inmet:1", "inmet", ["3509502", "3534401"]),
          warning("cemaden:1", "cemaden", ["3509502"]),
        ]);
      const read = { lastAttemptAt: NOW, lastSuccessAt: NOW, lastError: null };
      await db.collection<SourceDoc>("sources").insertMany([
        { _id: "inmet", ...read },
        { _id: "cemaden", ...read },
      ]);
    });

    it("is the whole state for new tabs", async () => {
      const now = NowResponseSchema.parse(await buildNow(db, NOW, "state"));
      expect(now.stations.map((s) => s.id).sort()).toEqual([
        "campinas",
        "osasco",
      ]);
      expect(now.levels?.stations.map((s) => s.id)).toEqual(["piracicaba"]);
      expect(now.warnings?.items).toHaveLength(2);
    });

    it("is the metro area for tabs opened before the state", async () => {
      const now = NowResponseSchema.parse(await buildNow(db, NOW, "metro"));
      expect(now.stations.map((s) => s.id)).toEqual(["osasco"]);
      expect(now.levels?.stations).toEqual([]);
      // They know only the metro area's city codes.
      expect(now.warnings?.items.map((w) => [w.id, w.cities])).toEqual([
        ["inmet:1", ["3534401"]],
      ]);
      const state = await buildNow(db, NOW, "state");
      expect(now.warnings?.cemaden).toEqual(state.warnings!.cemaden);
      expect(now.sources).toEqual(state.sources);
    });
  });
});
