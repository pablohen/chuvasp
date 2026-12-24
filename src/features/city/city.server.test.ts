import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { type Db, MongoClient } from "mongodb";
import { type City, cityNamed } from "~/features/area/cities";
import type { RainMonthDoc } from "~/features/month/collect.server";
import type { StationDoc } from "~/features/rain/collect.server";
import { loadState } from "~/features/rain/now.server";
import { openTestDb } from "~/lib/test-db";
import { loadCity } from "./city.server";
import { CityResponseSchema } from "./schemas";

const NOW = new Date("2026-12-22T21:10:00Z");

describe.skipIf(!process.env.MONGODB_TEST_URI)("loadCity", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const at = (_id: string, city: string, lat: number, lon: number) =>
    ({
      _id,
      name: "Teste",
      owner: "Cemaden",
      city,
      lat,
      lon,
      gap: 10,
      lastAt: NOW,
    }) satisfies StationDoc;
  const month = (...ids: string[]): RainMonthDoc => ({
    _id: "2026-12",
    at: NOW,
    days: ["2026-12-20", "2026-12-21"],
    stations: ids.map((id) => ({ id, mm: 12, days: 2, suspect: false })),
  });
  const load = async (name: string, now = NOW, from = db) =>
    CityResponseSchema.parse(
      await loadCity(from, cityNamed(name) as City, now),
    );
  const later = (ms: number) => new Date(NOW.getTime() + ms);

  it("adds the month at the city's stations", async () => {
    await db
      .collection<StationDoc>("stations")
      .insertMany([
        at("1", "Campinas", -22.9, -47.06),
        at("2", "Lucélia", -21.72, -51.02),
      ]);
    expect("months" in (await load("Campinas"))).toBe(false);
    await db.collection<RainMonthDoc>("rainMonths").insertOne(month("1", "2"));
    const { months } = await load("Campinas", later(60_000));
    expect(months).toMatchObject([{ month: "2026-12", elapsed: 21 }]);
    expect(months?.[0]?.stations.map((s) => s.id)).toEqual(["1"]);
  });

  it("adds the month at the nearest stations when the city has none", async () => {
    await db
      .collection<StationDoc>("stations")
      .insertOne(at("2", "Lucélia", -21.72, -51.02));
    await db.collection<RainMonthDoc>("rainMonths").insertOne(month("1", "2"));
    const { months } = await load("Adamantina");
    expect(months?.[0]?.stations.map((s) => s.id)).toEqual(["2"]);
  });

  it("keeps the rest of the page when the month can't be read", async () => {
    await db
      .collection<StationDoc>("stations")
      .insertOne(at("1", "Campinas", -22.9, -47.06));
    // Not what the collection stores.
    await db
      .collection<{ _id: string }>("rainMonths")
      .insertOne({ _id: "2026-12", days: ["2026-12-21"] } as { _id: string });
    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      const found = await load("Campinas");
      expect(found.stations).toHaveLength(1);
      expect("months" in found).toBe(false);
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });

  describe("with other cities asked for", () => {
    /** The same database, counting what is asked of it. */
    async function counted(run: (db: Db, asked: string[]) => Promise<void>) {
      const client = new MongoClient(process.env.MONGODB_TEST_URI as string, {
        monitorCommands: true,
      });
      const asked: string[] = [];
      client.on("commandStarted", ({ command }) => {
        if (command.find) asked.push(command.find);
      });
      try {
        await run(client.db(db.databaseName), asked);
      } finally {
        await client.close();
      }
    }
    const count = (asked: string[], name: string) =>
      asked.filter((a) => a === name).length;
    const store = async () => {
      await db
        .collection<StationDoc>("stations")
        .insertMany([
          at("1", "Campinas", -22.9, -47.06),
          at("2", "Lucélia", -21.72, -51.02),
        ]);
      await db
        .collection<RainMonthDoc>("rainMonths")
        .insertOne(month("1", "2"));
    };

    it("reads the database once for two at the same time", async () => {
      await store();
      await counted(async (from, asked) => {
        const [campinas, lucelia] = await Promise.all([
          load("Campinas", NOW, from),
          load("Lucélia", later(20), from),
        ]);
        expect(campinas.stations.map((s) => s.id)).toEqual(["1"]);
        expect(lucelia.stations.map((s) => s.id)).toEqual(["2"]);
        expect(campinas.months?.[0]?.stations.map((s) => s.id)).toEqual(["1"]);
        expect(lucelia.months?.[0]?.stations.map((s) => s.id)).toEqual(["2"]);
        // Ages are counted from when the data was read.
        expect(lucelia.generatedAt).toBe(campinas.generatedAt);
        for (const name of ["stations", "levels", "snapshots", "rainMonths"])
          expect([name, count(asked, name)]).toEqual([name, 1]);
        const before = asked.length;
        await load("Santos", later(59_999), from);
        expect(asked).toHaveLength(before);
      });
    });

    it("reads it again after 60 s", async () => {
      await store();
      await counted(async (from, asked) => {
        await load("Campinas", NOW, from);
        await db
          .collection<StationDoc>("stations")
          .insertOne(at("3", "Campinas", -22.9, -47.06));
        expect(
          (await load("Campinas", later(59_999), from)).stations,
        ).toHaveLength(1);
        const found = await load("Campinas", later(60_000), from);
        expect(found.stations).toHaveLength(2);
        expect(found.generatedAt).toBe(later(60_000).toISOString());
        for (const name of ["stations", "rainMonths"])
          expect([name, count(asked, name)]).toEqual([name, 2]);
      });
    });

    it("doesn't change what they share", async () => {
      await store();
      const before = JSON.stringify(await loadState(db, NOW));
      const first = await load("Campinas");
      await load("Adamantina");
      expect(JSON.stringify(await loadState(db, NOW))).toBe(before);
      expect(await load("Campinas")).toEqual(first);
    });
  });

  it("finds a city outside Greater São Paulo", async () => {
    await db.collection<StationDoc>("stations").insertOne({
      _id: "1",
      name: "Teste",
      owner: "Cemaden",
      city: "Campinas",
      lat: -22.9,
      lon: -47.06,
      gap: 10,
      lastAt: NOW,
    });
    const found = CityResponseSchema.parse(
      await loadCity(db, cityNamed("Campinas") as City, NOW),
    );
    expect(found.generatedAt).toBe(NOW.toISOString());
    expect(found.stations.map((s) => s.id)).toEqual(["1"]);
    // Never read this window: no data, not dry.
    expect(found.stations[0]?.h1).toBeNull();
  });
});
