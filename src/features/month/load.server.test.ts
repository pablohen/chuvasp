import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import type { RainMonthDoc } from "./collect.server";
import { loadMonths } from "./load.server";
import { usualAt } from "./normals.server";

const NOW = new Date("2027-01-15T15:00:00Z");
const campinas = { id: "campinas", lat: -22.9, lon: -47.06 };
const ubatuba = { id: "ubatuba", lat: -23.43, lon: -45.08 };

const doc = (
  month: string,
  days: number,
  stations: [id: string, days: number][],
): RainMonthDoc => ({
  _id: month,
  at: NOW,
  days: Array.from(
    { length: days },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  ),
  stations: stations.map(([id, own]) => ({
    id,
    mm: 96.4,
    days: own,
    suspect: id === "ubatuba",
  })),
});

describe.skipIf(!process.env.MONGODB_TEST_URI)("loadMonths", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const store = (...docs: RainMonthDoc[]) =>
    db.collection<RainMonthDoc>("rainMonths").insertMany(docs);
  const load = (now = NOW, stations = [campinas, ubatuba]) =>
    loadMonths(db, stations, now);

  it("is absent without a stored day", async () => {
    expect(await load()).toBeUndefined();
  });

  it("keeps this month when no station here has a total", async () => {
    await store(
      doc("2026-12", 31, [["other", 31]]),
      doc("2027-01", 14, [["other", 14]]),
    );
    expect(await load()).toEqual([
      {
        month: "2027-01",
        until: "2027-01-14",
        elapsed: 14,
        length: 31,
        stations: [],
      },
    ]);
  });

  it("is absent when the page shows no station", async () => {
    await store(doc("2027-01", 14, [["other", 14]]));
    expect(await load(NOW, [])).toBeUndefined();
  });

  it("goes over the end of the year", async () => {
    await store(
      doc("2026-11", 30, [["campinas", 30]]),
      doc("2026-12", 30, [["campinas", 30]]),
    );
    const eve = await load(new Date("2026-12-31T15:00:00Z"));
    expect(eve).toMatchObject([
      { month: "2026-12", until: "2026-12-30", elapsed: 30, length: 31 },
      { month: "2026-11", elapsed: 30, length: 30 },
    ]);
  });

  it("counts the last month as over when its last day wasn't read", async () => {
    await store(doc("2026-12", 30, [["campinas", 30]]));
    expect(await load()).toMatchObject([
      { until: "2026-12-30", elapsed: 31, length: 31 },
    ]);
  });

  it("keeps the last month with exactly 90% of its days", async () => {
    const now = new Date("2026-12-01T15:00:00Z");
    await store(doc("2026-11", 30, [["campinas", 27]]));
    expect(await load(now)).toHaveLength(1);
    await db.collection("rainMonths").deleteMany({});
    await store(doc("2026-11", 30, [["campinas", 26]]));
    // The copy that requests share lasts 60 s.
    expect(await load(new Date(now.getTime() + 60_000))).toBeUndefined();
  });

  it("gives this month, then the last one, with these stations only", async () => {
    await store(
      doc("2026-11", 30, [["campinas", 30]]),
      doc("2026-12", 31, [["campinas", 31]]),
      doc("2027-01", 14, [
        ["other", 14],
        ["ubatuba", 14],
        ["campinas", 9],
      ]),
    );
    const usual = usualAt(campinas, 1)!;
    const coast = usualAt(ubatuba, 1)!;
    expect(usual.rough).toBe(false);
    expect(coast.rough).toBe(true);
    const months = await load();
    expect(months?.map((m) => m.month)).toEqual(["2027-01", "2026-12"]);
    expect(months?.[0]).toEqual({
      month: "2027-01",
      until: "2027-01-14",
      elapsed: 14,
      length: 31,
      stations: [
        {
          id: "campinas",
          mm: 96.4,
          days: 9,
          usual: usual.mm,
          rough: false,
          suspect: false,
        },
        {
          id: "ubatuba",
          mm: 96.4,
          days: 14,
          usual: coast.mm,
          rough: true,
          suspect: true,
        },
      ],
    });
    // Each month has its own usual.
    expect(months?.[1]).toMatchObject({ elapsed: 31, length: 31 });
    expect(months?.[1]?.stations).toMatchObject([
      { id: "campinas", usual: usualAt(campinas, 12)!.mm },
    ]);
  });

  it("knows no usual out at sea", async () => {
    await store(doc("2027-01", 14, [["sea", 14]]));
    const months = await load(NOW, [{ id: "sea", lat: -25.4, lon: -44.2 }]);
    expect(months?.[0]?.stations).toMatchObject([
      { usual: null, rough: false },
    ]);
  });

  it("counts the days over, not those read", async () => {
    await store(doc("2027-01", 13, [["campinas", 13]]));
    // 00:30 on the 15th in Brasília: the 14th isn't read before 02:00.
    const months = await load(new Date("2027-01-15T03:30:00Z"));
    expect(months).toMatchObject([{ until: "2027-01-13", elapsed: 14 }]);
    // 23:30 on the 14th there.
    const before = await load(new Date("2027-01-15T02:30:00Z"));
    expect(before).toMatchObject([{ elapsed: 13 }]);
  });

  it("leaves out the last month when every station here lacks over 10% of it", async () => {
    await store(
      doc("2026-12", 31, [
        ["campinas", 27],
        ["other", 31],
      ]),
      doc("2027-01", 14, [["campinas", 14]]),
    );
    expect((await load())?.map((m) => m.month)).toEqual(["2027-01"]);
  });

  it("keeps the last month when one station here has enough of it", async () => {
    await store(
      doc("2026-12", 31, [
        ["campinas", 28],
        ["ubatuba", 6],
      ]),
    );
    const months = await load();
    expect(months?.map((m) => m.month)).toEqual(["2026-12"]);
    expect(months?.[0]?.stations.map((s) => s.days)).toEqual([28, 6]);
  });

  it("gives only the last month on the 1st", async () => {
    await store(doc("2027-02", 28, [["campinas", 28]]));
    const months = await load(new Date("2027-03-01T15:00:00Z"));
    expect(months).toMatchObject([
      { month: "2027-02", elapsed: 28, length: 28 },
    ]);
  });
});
