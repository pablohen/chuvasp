import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import {
  collectRain,
  type SnapshotDoc,
  type SourceDoc,
  type StationDoc,
} from "./collect.server";
import sibh1 from "./fixtures/sibh-1h.json";
import sibh6 from "./fixtures/sibh-6h.json";
import sibh24 from "./fixtures/sibh-24h.json";

const AT = new Date("2026-12-22T21:07:00Z");
const LATER = new Date("2026-12-22T21:20:00Z");
const BODIES: Record<string, unknown> = { 1: sibh1, 6: sibh6, 24: sibh24 };

/** Serves the fixtures; `failures[hours]` requests fail before it works. */
function sibh(failures: Record<string, number> = {}): typeof fetch {
  const left = { ...failures };
  return (async (url: string) => {
    const hours = new URL(url).searchParams.get("hours") ?? "";
    if ((left[hours] ?? 0) > 0) {
      left[hours] = (left[hours] ?? 0) - 1;
      return new Response("<html>oops</html>", { status: 500 });
    }
    return Response.json(BODIES[hours]);
  }) as unknown as typeof fetch;
}

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectRain", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const snapshots = () =>
    db.collection<SnapshotDoc>("snapshots").find().sort({ _id: 1 }).toArray();
  const source = () =>
    db.collection<SourceDoc>("sources").findOne({ _id: "rain" });

  it("stores a run", async () => {
    expect(await collectRain(db, AT, sibh())).toEqual({
      ok: true,
      stations: 10,
    });
    const [snapshot] = await snapshots();
    expect(snapshot?._id).toBe("2026-12-22T21:00Z");
    expect(snapshot?.at).toEqual(AT);
    expect(snapshot?.readings).toContainEqual({
      id: "96",
      h1: null,
      h6: 11.8,
      h24: 11.8,
    });
    const osasco = await db
      .collection<StationDoc>("stations")
      .findOne({ _id: "200" });
    expect(osasco).toMatchObject({ city: "Osasco", gap: 60 });
    expect(await source()).toEqual({
      _id: "rain",
      lastAttemptAt: AT,
      lastSuccessAt: AT,
      lastError: null,
    });
  });

  it("changes nothing when it runs twice in a slot", async () => {
    await collectRain(db, AT, sibh());
    await collectRain(db, AT, sibh());
    expect(await snapshots()).toHaveLength(1);
    expect(await db.collection("stations").countDocuments()).toBe(10);
  });

  it("adds a snapshot in the next slot", async () => {
    await collectRain(db, AT, sibh());
    await collectRain(db, LATER, sibh());
    expect((await snapshots()).map((s) => s._id)).toEqual([
      "2026-12-22T21:00Z",
      "2026-12-22T21:15Z",
    ]);
  });

  it("keeps the last snapshot when one request keeps failing", async () => {
    await collectRain(db, AT, sibh());
    const before = await snapshots();
    expect(await collectRain(db, LATER, sibh({ 6: 2 }))).toEqual({
      ok: false,
      stations: 0,
    });
    expect(await snapshots()).toEqual(before);
    expect(await source()).toEqual({
      _id: "rain",
      lastAttemptAt: LATER,
      lastSuccessAt: AT,
      lastError: "SIBH 6 h: HTTP 500",
    });
  });

  it("records a first run that fails", async () => {
    await collectRain(db, AT, sibh({ 1: 2 }));
    expect(await source()).toMatchObject({
      lastSuccessAt: null,
      lastError: "SIBH 1 h: HTTP 500",
    });
  });

  it("retries a request once", async () => {
    const run = await collectRain(db, AT, sibh({ 24: 1 }));
    expect(run.ok).toBe(true);
  });

  it("expires snapshots after 7 days", async () => {
    await collectRain(db, AT, sibh());
    const indexes = await db.collection("snapshots").indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({ key: { at: 1 }, expireAfterSeconds: 604800 }),
    );
  });
});
