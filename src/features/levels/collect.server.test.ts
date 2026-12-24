import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import type { SourceDoc } from "~/features/rain/collect.server";
import { openTestDb } from "~/lib/test-db";
import { collectLevels, type LevelDoc } from "./collect.server";
import levels1 from "./fixtures/levels-1h.json";
import levels3 from "./fixtures/levels-3h.json";
import levels24 from "./fixtures/levels-24h.json";

const AT = new Date("2026-12-23T20:52:00Z");
const LATER = new Date("2026-12-23T21:07:00Z");
const BODIES = { 1: levels1, 3: levels3, 24: levels24 };

/** Serves the fixtures; the `failing` window always answers 500. */
function sibh(
  failing?: string,
  bodies: Record<string, unknown> = BODIES,
): typeof fetch {
  return (async (url: string) => {
    const hours = new URL(url).searchParams.get("hours") ?? "";
    return hours === failing
      ? new Response("<html>oops</html>", { status: 500 })
      : Response.json(bodies[hours]);
  }) as unknown as typeof fetch;
}

/** The fixtures after Mercado Municipal has left every window. */
const withoutMercado = Object.fromEntries(
  Object.entries(BODIES).map(([hours, { measurements }]) => [
    hours,
    {
      measurements: (measurements as { station_prefix_id: string }[]).filter(
        (m) => m.station_prefix_id !== "33767",
      ),
    },
  ]),
);

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectLevels", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const levels = () =>
    db.collection<LevelDoc>("levels").find().sort({ _id: 1 }).toArray();
  const mercado = () =>
    db.collection<LevelDoc>("levels").findOne({ _id: "33767" });
  const source = () =>
    db.collection<SourceDoc>("sources").findOne({ _id: "levels" });

  it("stores the stations", async () => {
    expect(await collectLevels(db, AT, sibh())).toEqual({
      ok: true,
      stations: 11,
    });
    expect(await levels()).toHaveLength(11);
    const doc = await mercado();
    expect(doc).toMatchObject({
      city: "São Paulo",
      trend: "rising",
      changeCm: 95,
    });
    expect(doc?.lastAt).toBeInstanceOf(Date);
    expect(doc).not.toHaveProperty("id");
    expect(await source()).toEqual({
      _id: "levels",
      lastAttemptAt: AT,
      lastSuccessAt: AT,
      lastError: null,
    });
  });

  it("changes nothing when it runs twice", async () => {
    await collectLevels(db, AT, sibh());
    const before = await levels();
    await collectLevels(db, AT, sibh());
    expect(await levels()).toEqual(before);
  });

  it("keeps the last levels when any window fails", async () => {
    await collectLevels(db, AT, sibh());
    const before = await levels();
    for (const hours of ["1", "3", "24"]) {
      expect(
        await collectLevels(db, LATER, sibh(hours, withoutMercado)),
      ).toEqual({ ok: false, stations: 0 });
      expect(await levels()).toEqual(before);
      expect(await source()).toEqual({
        _id: "levels",
        lastAttemptAt: LATER,
        lastSuccessAt: AT,
        lastError: `SIBH ${hours} h: HTTP 500`,
      });
    }
  });

  it("keeps a station that left the list, without its trend", async () => {
    await collectLevels(db, AT, sibh());
    const before = await mercado();
    await collectLevels(db, LATER, sibh(undefined, withoutMercado));
    expect(await mercado()).toEqual({
      ...(before as LevelDoc),
      trend: null,
      changeCm: null,
    });
  });
});
