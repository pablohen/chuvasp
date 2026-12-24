import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import {
  collectRain,
  type SnapshotDoc,
  type SourceDoc,
  type StationDoc,
} from "./collect.server";
import { buildNow } from "./now.server";
import sibh1 from "./fixtures/sibh-1h.json";
import sibh6 from "./fixtures/sibh-6h.json";
import sibh24 from "./fixtures/sibh-24h.json";

const AT = new Date("2026-12-22T21:07:00Z");
const LATER = new Date("2026-12-22T21:20:00Z");
const BODIES: Record<string, unknown> = { 1: sibh1, 6: sibh6, 24: sibh24 };
/** INMET's windows, 3 hours longer, answer like the usual ones. */
const USUAL: Record<string, string> = { 4: "1", 9: "6", 27: "24" };

/** Serves the fixtures; `failures[hours]` requests fail before it works. */
function sibh(
  failures: Record<string, number> = {},
  bodies = BODIES,
): typeof fetch {
  const left = { ...failures };
  return (async (url: string) => {
    const hours = new URL(url).searchParams.get("hours") ?? "";
    if ((left[hours] ?? 0) > 0) {
      left[hours] = (left[hours] ?? 0) - 1;
      return new Response("<html>oops</html>", { status: 500 });
    }
    return Response.json(bodies[hours] ?? bodies[USUAL[hours] ?? ""]);
  }) as unknown as typeof fetch;
}

/** The fixtures with station 200 reporting these totals. */
function osasco(h1: number, h6: number, h24: number): typeof fetch {
  const values: Record<string, number> = { 1: h1, 6: h6, 24: h24 };
  const bodies = Object.fromEntries(
    Object.entries({ 1: sibh1, 6: sibh6, 24: sibh24 }).map(([hours, body]) => [
      hours,
      {
        measurements: body.measurements.map((m) =>
          String(m.station_prefix_id) === "200"
            ? { ...m, value: values[hours] }
            : m,
        ),
      },
    ]),
  );
  return sibh({}, bodies);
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
      stations: 12,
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
    expect(await db.collection("stations").countDocuments()).toBe(12);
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

  it("fails when SIBH answers 200 without JSON", async () => {
    const html = (async () =>
      new Response("<html>manutenção</html>")) as unknown as typeof fetch;
    expect((await collectRain(db, AT, html)).ok).toBe(false);
    expect(await snapshots()).toHaveLength(0);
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

  describe("after an impossible total", () => {
    const after = (hours: number) => new Date(AT.getTime() + hours * 3600_000);
    const reading = async () => {
      const { stations } = await buildNow(db, after(0), "state");
      const s = stations.find(({ id }) => id === "200");
      return [s?.h1, s?.h6, s?.h24];
    };

    it("hides each total until the spike has left its window", async () => {
      await collectRain(db, AT, osasco(350, 350, 350));
      expect(await reading()).toEqual([null, null, null]);
      await collectRain(db, after(2), osasco(1, 351, 351));
      expect(await reading()).toEqual([1, null, null]);
      await collectRain(db, after(5.75), osasco(0, 351, 351));
      expect(await reading()).toEqual([0, null, null]);
      await collectRain(db, after(6.25), osasco(0, 1, 351));
      expect(await reading()).toEqual([0, 1, null]);
      await collectRain(db, after(23.75), osasco(0, 0, 351));
      expect(await reading()).toEqual([0, 0, null]);
      await collectRain(db, after(24.25), osasco(0, 0, 1));
      expect(await reading()).toEqual([0, 0, 1]);
    });

    it("starts over when the gauge spikes again", async () => {
      await collectRain(db, AT, osasco(350, 350, 350));
      await collectRain(db, after(5), osasco(300, 650, 650));
      await collectRain(db, after(7), osasco(0, 300, 650));
      expect(await reading()).toEqual([0, null, null]);
    });

    it("leaves the other stations alone", async () => {
      await collectRain(db, AT, osasco(350, 350, 350));
      await collectRain(db, after(2), osasco(1, 351, 351));
      const [, second] = await snapshots();
      expect(second?.readings).toContainEqual({
        id: "96",
        h1: null,
        h6: 11.8,
        h24: 11.8,
      });
    });

    it("keeps the internal mark out of the API", async () => {
      await collectRain(db, AT, osasco(350, 350, 350));
      const { stations } = await buildNow(db, AT, "state");
      for (const s of stations) expect(s).not.toHaveProperty("brokenAt");
    });
  });

  describe("INMET, which SIBH stamps 3 hours early", () => {
    const inmet = (value: number) => ({
      measurements: [
        ...sibh24.measurements,
        {
          ...sibh24.measurements[0],
          station_prefix_id: "174",
          station_owner: "INMET",
          measurement_gap: 60,
          value,
          max_date: "2026-12-22T18:00:00.000Z",
        },
      ],
    });
    const bodies = {
      ...BODIES,
      24: inmet(2),
      4: inmet(3),
      9: inmet(6),
      27: inmet(9),
    };

    it("stores its real time and totals", async () => {
      await collectRain(db, AT, sibh({}, bodies));
      const { stations } = await buildNow(db, AT, "state");
      const mirante = stations.find(({ id }) => id === "174");
      expect(mirante).toMatchObject({
        lastAt: "2026-12-22T21:00:00.000Z",
        h1: 3,
        h6: 6,
        h24: 9,
      });
      expect(mirante).not.toHaveProperty("early");
    });

    it("keeps the last snapshot when its windows fail", async () => {
      const run = await collectRain(db, AT, sibh({ 27: 2 }, bodies));
      expect(run.ok).toBe(false);
      expect(await snapshots()).toHaveLength(0);
    });
  });

  it("expires snapshots after 7 days", async () => {
    await collectRain(db, AT, sibh());
    const indexes = await db.collection("snapshots").indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({ key: { at: 1 }, expireAfterSeconds: 604800 }),
    );
  });
});
