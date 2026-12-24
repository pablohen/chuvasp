import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { type City, cityNamed } from "~/features/area/cities";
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
