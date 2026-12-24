import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { Db } from "mongodb";
import { openTestDb } from "~/lib/test-db";
import type { StationDoc } from "../rain/collect.server";
import {
  collectRainDays,
  type RainDayDoc,
  type RainMonthDoc,
} from "./collect.server";
import { dayWindows } from "./days";
import long from "./fixtures/sibh-long.json";
import short from "./fixtures/sibh-short.json";

/** 02:00 in Brasília on the 25th: the 24th can be read. */
const AT = new Date("2026-12-25T05:00:00Z");
const YESTERDAY = "2026-12-24";

/** The fixture's windows with INMET's station, "174", reporting `mm`. */
const withInmet = (mm: number) => ({
  measurements: long.measurements.map((m) =>
    m.station_prefix_id === "174" ? { ...m, value: mm } : m,
  ),
});

/** The window starting `i` quarters into the day, cut from the fixtures. */
const quarter = (i: number) => ({
  measurements: long.measurements.map((m) => {
    const since = Number(
      short.measurements.find(
        (other) => other.station_prefix_id === m.station_prefix_id,
      )?.qtd ?? 0,
    );
    const qtd = since + Math.round(((Number(m.qtd) - since) * (4 - i)) / 4);
    return { ...m, qtd: String(qtd) };
  }),
});

/**
 * Answers the windows of `day` asked at `now`: INMET's pair, 3 hours longer,
 * has 7 mm at "174" instead of 0. Records the hours asked.
 */
function sibh(day: string, now: Date, asked: number[] = []): typeof fetch {
  const usual = dayWindows(day, now);
  const late = dayWindows(day, now, true);
  const bodies = new Map<number | undefined, unknown>([
    ...[long, quarter(1), quarter(2), quarter(3), short].map(
      (body, i) => [usual[i], body] as const,
    ),
    [late[0], withInmet(7)],
    [late[1], short],
  ]);
  return (async (url: string) => {
    const hours = Number(new URL(url).searchParams.get("hours"));
    asked.push(hours);
    const body = bodies.get(hours);
    return body ? Response.json(body) : new Response("", { status: 500 });
  }) as unknown as typeof fetch;
}

/** `sibh` for yesterday, with the window of `hours` always failing. */
function failing(hours: number | undefined, asked: number[] = []) {
  const good = sibh(YESTERDAY, AT);
  return (async (url: string) => {
    const window = Number(new URL(url).searchParams.get("hours"));
    asked.push(window);
    return window === hours ? new Response("", { status: 500 }) : good(url);
  }) as unknown as typeof fetch;
}

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectRainDays", () => {
  let db: Db;
  let drop: () => Promise<void>;
  let log: ReturnType<typeof spyOn>;
  beforeEach(async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    ({ db, drop } = await openTestDb());
    await db.collection<StationDoc>("stations").insertMany(
      long.measurements.map((m) => ({
        _id: m.station_prefix_id,
        name: m.station_name,
        owner: m.station_owner,
        city: "",
        lat: Number(m.latitude),
        lon: Number(m.longitude),
        gap: m.measurement_gap,
        lastAt: AT,
        ...(m.station_owner === "INMET" && { early: true as const }),
      })),
    );
  });
  afterEach(async () => {
    log.mockRestore();
    await drop();
  });

  const days = () =>
    db.collection<RainDayDoc>("rainDays").find().sort({ _id: 1 }).toArray();
  const months = () =>
    db.collection<RainMonthDoc>("rainMonths").find().sort({ _id: 1 }).toArray();
  const store = (_id: string, mm = 1) =>
    db
      .collection<RainDayDoc>("rainDays")
      .insertOne({ _id, at: AT, readings: [{ id: "3", mm }] });

  it("waits until 02:00 to read the day that ended", async () => {
    const asked: number[] = [];
    const before = new Date("2026-12-25T04:59:00Z");
    expect(
      await collectRainDays(db, before, sibh(YESTERDAY, before, asked)),
    ).toEqual({ ok: true, day: null });
    expect(asked).toEqual([]);
  });

  it("stores yesterday, with INMET from the longer windows", async () => {
    const asked: number[] = [];
    expect(await collectRainDays(db, AT, sibh(YESTERDAY, AT, asked))).toEqual({
      ok: true,
      day: YESTERDAY,
    });
    expect(asked).toHaveLength(7);
    expect(await days()).toEqual([
      {
        _id: YESTERDAY,
        at: AT,
        readings: [
          { id: "3", mm: 3.2 },
          { id: "851", mm: 4 },
          { id: "174", mm: 7 },
        ],
      },
    ]);
  });

  it("asks for nothing when both days are stored", async () => {
    await store(YESTERDAY);
    await store("2026-12-23");
    const asked: number[] = [];
    expect(await collectRainDays(db, AT, sibh(YESTERDAY, AT, asked))).toEqual({
      ok: true,
      day: null,
    });
    expect(asked).toEqual([]);
  });

  it("then reads the day before, if it is missing", async () => {
    await store(YESTERDAY);
    expect(await collectRainDays(db, AT, sibh("2026-12-23", AT))).toEqual({
      ok: true,
      day: "2026-12-23",
    });
    expect((await days()).map((d) => d._id)).toEqual(["2026-12-23", YESTERDAY]);
  });

  it("gives up on the day before once it is over 72 hours back", async () => {
    await store(YESTERDAY);
    // 21:00 on the 25th: INMET's window would be 72 hours and 2 minutes.
    const late = new Date("2026-12-26T00:00:00Z");
    const asked: number[] = [];
    expect(
      await collectRainDays(db, late, sibh("2026-12-23", late, asked)),
    ).toEqual({ ok: true, day: null });
    expect(asked).toEqual([]);
  });

  it.each([
    ["the day's start", false, 0],
    ["its noon", false, 2],
    ["INMET's end", true, 1],
  ])(
    "stores nothing when the window at %s fails, and tries again",
    async (_, early, i) => {
      const hours = dayWindows(YESTERDAY, AT, early)[i];
      expect(await collectRainDays(db, AT, failing(hours))).toEqual({
        ok: false,
        day: YESTERDAY,
      });
      expect(await days()).toEqual([]);
      expect(await months()).toEqual([]);
      expect((await collectRainDays(db, AT, sibh(YESTERDAY, AT))).ok).toBe(
        true,
      );
      expect(await days()).toHaveLength(1);
    },
  );

  it("asks for no more windows once one has failed", async () => {
    const asked: number[] = [];
    await collectRainDays(db, AT, failing(dayWindows(YESTERDAY, AT)[0], asked));
    // It, the one asked with it, and its retry.
    expect(asked).toHaveLength(3);
  });

  it("asks for each pair of ends together, before the quarters", async () => {
    const asked: number[] = [];
    await collectRainDays(db, AT, sibh(YESTERDAY, AT, asked));
    const [start, , , , end] = dayWindows(YESTERDAY, AT);
    expect(asked.slice(0, 4)).toEqual([
      start!,
      end!,
      ...dayWindows(YESTERDAY, AT, true),
    ]);
  });

  it("asks for at most 2 windows at a time", async () => {
    const good = sibh(YESTERDAY, AT);
    let active = 0;
    let peak = 0;
    const slow = (async (url: string) => {
      peak = Math.max(peak, ++active);
      await Bun.sleep(5);
      active--;
      return good(url);
    }) as unknown as typeof fetch;
    expect((await collectRainDays(db, AT, slow)).ok).toBe(true);
    expect(peak).toBe(2);
  });

  it("starts no request after 25 seconds", async () => {
    const real = performance.now.bind(performance);
    let skipped = 0;
    const clock = spyOn(performance, "now").mockImplementation(
      () => real() + skipped,
    );
    const asked: number[] = [];
    const good = sibh(YESTERDAY, AT, asked);
    const slow = (async (url: string) => {
      skipped += 10_000;
      return good(url);
    }) as unknown as typeof fetch;
    const result = await collectRainDays(db, AT, slow).finally(() =>
      clock.mockRestore(),
    );
    expect(result).toEqual({ ok: false, day: YESTERDAY });
    expect(asked).toHaveLength(3);
    expect(await days()).toEqual([]);
  });

  it("leaves out an INMET station it doesn't know yet", async () => {
    await db.collection<StationDoc>("stations").deleteOne({ _id: "174" });
    await collectRainDays(db, AT, sibh(YESTERDAY, AT));
    expect((await days())[0]?.readings.map((r) => r.id)).toEqual(["3", "851"]);
  });

  it("fails rather than store a day without a trustworthy total", async () => {
    const silent = {
      measurements: long.measurements.map((m) => ({ ...m, qtd: "1" })),
    };
    const fetcher = (async () =>
      Response.json(silent)) as unknown as typeof fetch;
    expect((await collectRainDays(db, AT, fetcher)).ok).toBe(false);
    expect(await days()).toEqual([]);
  });

  it("rebuilds the month from its days, counting each once", async () => {
    await store("2026-12-23", 10);
    await store("2026-11-30", 50);
    await collectRainDays(db, AT, sibh(YESTERDAY, AT));
    // As if storing the day had failed after the month: it is read again.
    await db.collection<RainDayDoc>("rainDays").deleteOne({ _id: YESTERDAY });
    await collectRainDays(db, AT, sibh(YESTERDAY, AT));
    expect(await months()).toEqual([
      {
        _id: "2026-12",
        at: AT,
        days: ["2026-12-23", YESTERDAY],
        stations: [
          { id: "3", mm: 13.2, days: 2, suspect: false },
          { id: "851", mm: 4, days: 1, suspect: false },
          { id: "174", mm: 7, days: 1, suspect: false },
        ],
      },
    ]);
  });

  it("puts the last day of a month in that month", async () => {
    const first = new Date("2027-01-01T05:00:00Z");
    await collectRainDays(db, first, sibh("2026-12-31", first));
    expect((await months()).map((m) => [m._id, m.days])).toEqual([
      ["2026-12", ["2026-12-31"]],
    ]);
  });
});
