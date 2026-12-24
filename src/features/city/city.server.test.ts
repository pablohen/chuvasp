import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { Db } from "mongodb";
import { type City, cityNamed } from "~/features/area/cities";
import type { RainMonthDoc } from "~/features/month/collect.server";
import type { StationDoc } from "~/features/rain/collect.server";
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
  const load = async (name: string) =>
    CityResponseSchema.parse(await loadCity(db, cityNamed(name) as City, NOW));

  it("adds the month at the city's stations", async () => {
    await db
      .collection<StationDoc>("stations")
      .insertMany([
        at("1", "Campinas", -22.9, -47.06),
        at("2", "Lucélia", -21.72, -51.02),
      ]);
    expect("months" in (await load("Campinas"))).toBe(false);
    await db.collection<RainMonthDoc>("rainMonths").insertOne(month("1", "2"));
    const { months } = await load("Campinas");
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
