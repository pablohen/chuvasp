import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { Db } from "mongodb";
import type { SourceDoc } from "~/features/rain/collect.server";
import { openTestDb } from "~/lib/test-db";
import { floodPhase } from "./active";
import {
  collectFloods,
  type FloodDayDoc,
  type FloodDoc,
  loadFloods,
} from "./collect.server";
import * as place from "./place";

const read = (name: string) =>
  Bun.file(new URL(`./fixtures/${name}.html`, import.meta.url)).text();
const heavy = await read("2026-12-16");
const dry = await read("dry");

/** A real page, as CGE would send it for another day. */
const dated = (html: string, day: string) =>
  html.replace(
    /(name="dataBusca" value=")[^"]*/,
    `$1${day.split("-").reverse().join("/")}`,
  );

/** The heavy page cut down to some of its floods, with its counts put right. */
function only(...texts: string[]) {
  let all = 0;
  const page = heavy
    .split(/(?=class="bairro )/)
    .map((district) => {
      let found = 0;
      return district
        .replace(/<div class="ponto-de-alagamento">.*?<\/div>/gs, (entry) => {
          if (!texts.some((text) => entry.includes(text))) return "";
          found++;
          all++;
          return entry;
        })
        .replace(/(class="total-pts [^"]*">\s*)\d+/, (_, tag) => tag + found);
    })
    .join("");
  let summaries = 0;
  return page.replace(
    /(ransitáveis = )\d+/g,
    (_, text) => text + (summaries++ === 0 ? all : 0),
  );
}

const ENDED = "a 23:04<br/>R DOMINGOS MARCHETTI</li>"; // From 17:22
const OPEN = "<br/>RUA VITÓRIA</li>"; // Since 09:00
const both = only(ENDED, OPEN);
/** A page whose open flood is over. */
const close = (html: string, start: string, end: string) =>
  html
    .replace(`De ${start} a`, `De ${start} a ${end}`)
    .replace('class="ativo-', 'class="inativo-');
const closed = close(both, "09:00", "18:30");

const TODAY = "2026-12-16";
const AT = new Date("2026-12-16T20:00:00Z");
const LATER = new Date("2026-12-16T20:15:00Z");
const OPEN_ID = `${TODAY}|RUA VITÓRIA|AMBOS|PARQUE JARDIM HELENA e arredores|09:00`;
const HOUR_MS = 3600_000;

/**
 * Serves each day's page and notes the days asked for. Days not listed are
 * dry; a null one is an HTTP 500.
 */
function cge(pages: Record<string, string | null> = {}) {
  const asked: string[] = [];
  const fetcher = (async (url: string) => {
    const day = (new URL(url).searchParams.get("dataBusca") ?? "")
      .split("/")
      .reverse()
      .join("-");
    asked.push(day);
    const page = day in pages ? pages[day] : dry;
    return page
      ? new Response(dated(page, day))
      : new Response("oops", { status: 500 });
  }) as unknown as typeof fetch;
  return { fetcher, asked };
}

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectFloods", () => {
  let db: Db;
  let drop: () => Promise<void>;
  let log: ReturnType<typeof spyOn>;
  beforeEach(async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    ({ db, drop } = await openTestDb());
  });
  afterEach(async () => {
    log.mockRestore();
    await drop();
  });

  const floods = () => db.collection<FloodDoc>("floods");
  const days = () => db.collection<FloodDayDoc>("floodDays");
  const source = () =>
    db.collection<SourceDoc>("sources").findOne({ _id: "floods" });
  const current = async (now: Date) =>
    (await loadFloods(db, now)).items.map((f) => f.street).sort();
  const run = (now: Date, pages?: Record<string, string | null>) =>
    collectFloods(db, now, cge(pages).fetcher);
  /** Marks every day before `day` as read, so that nothing is filled in. */
  async function history(day: string) {
    const docs: FloodDayDoc[] = [];
    for (
      let ms = Date.parse("2025-01-01");
      ms < Date.parse(day);
      ms += 24 * HOUR_MS
    )
      docs.push({
        _id: new Date(ms).toISOString().slice(0, 10),
        readAt: new Date(ms + 40 * HOUR_MS),
        count: 0,
        placeVersion: place.PLACE_VERSION,
        failedAt: null,
      });
    await days().insertMany(docs);
  }

  describe("today", () => {
    beforeEach(() => history(TODAY));

    it("stores each flood once, placed, and returns it", async () => {
      expect(await run(AT, { [TODAY]: heavy })).toEqual({
        ok: true,
        floods: 103,
        filled: 0,
      });
      await run(LATER, { [TODAY]: heavy });
      expect(await floods().countDocuments()).toBe(103);
      expect(await days().findOne({ _id: TODAY })).toEqual({
        _id: TODAY,
        readAt: LATER,
        count: 103,
        placeVersion: place.PLACE_VERSION,
        failedAt: null,
      });
      const loaded = await loadFloods(db, LATER);
      expect(loaded.status).toEqual({
        lastSuccessAt: LATER.toISOString(),
        failing: false,
      });
      expect(loaded.items).toHaveLength(103);
      expect(
        loaded.items.find((f) => f.street === "R DOMINGOS MARCHETTI"),
      ).toEqual({
        id: `${TODAY}|R DOMINGOS MARCHETTI|AMBOS|R MAEST GABRIEL MIGLIORI|17:22`,
        day: TODAY,
        zone: "Zona Norte",
        district: "Casa Verde",
        street: "R DOMINGOS MARCHETTI",
        direction: "AMBOS",
        reference: "R MAEST GABRIEL MIGLIORI",
        startsAt: "2026-12-16T20:22:00.000Z",
        endsAt: "2026-12-17T02:04:00.000Z",
        open: false,
        passable: false,
        place: {
          precision: "intersection",
          at: [expect.any(Number), expect.any(Number)],
        },
      });
    });

    it("updates a flood that ends", async () => {
      await run(AT, { [TODAY]: both });
      expect(await floods().findOne({ _id: OPEN_ID })).toMatchObject({
        open: true,
        endsAt: null,
      });
      await run(LATER, { [TODAY]: closed });
      expect(await floods().countDocuments()).toBe(2);
      expect(await floods().findOne({ _id: OPEN_ID })).toMatchObject({
        open: false,
        endsAt: new Date("2026-12-16T21:30:00Z"),
        lastSeenAt: LATER,
      });
    });

    it("drops a flood gone from the next read, but keeps its document", async () => {
      await run(AT, { [TODAY]: both });
      await run(LATER, { [TODAY]: only(ENDED) });
      expect(await current(LATER)).toEqual(["R DOMINGOS MARCHETTI"]);
      expect(await floods().countDocuments()).toBe(2);
      await run(new Date("2026-12-16T20:30:00Z"));
      expect(await current(LATER)).toEqual([]);
      expect(await floods().countDocuments()).toBe(2);
    });

    it("keeps the last floods when a read fails, and says so", async () => {
      await run(AT, { [TODAY]: both });
      const { fetcher, asked } = cge({ [TODAY]: null });
      expect(await collectFloods(db, LATER, fetcher)).toEqual({
        ok: false,
        floods: 0,
        filled: 0,
      });
      expect(asked).toEqual([TODAY, TODAY]);
      expect(await current(LATER)).toHaveLength(2);
      expect((await loadFloods(db, LATER)).status).toEqual({
        lastSuccessAt: AT.toISOString(),
        failing: true,
      });
      expect(await source()).toMatchObject({
        lastError: `CGE ${TODAY}: HTTP 500`,
      });
      expect(await days().findOne({ _id: TODAY })).toMatchObject({
        readAt: AT,
      });
    });

    it("changes nothing when an older run finishes after a newer one", async () => {
      await run(LATER, { [TODAY]: closed });
      const before = await loadFloods(db, LATER);
      const day = await days().findOne({ _id: TODAY });
      await run(AT, { [TODAY]: only(OPEN, ENDED, "<br/>R CHICO PONTES</li>") });
      expect(await loadFloods(db, LATER)).toEqual(before);
      expect(await days().findOne({ _id: TODAY })).toEqual(day);
    });

    it("writes the floods before their day, losing none if it stops", async () => {
      await run(AT, { [TODAY]: both });
      const collection = db.collection.bind(db);
      const broken = spyOn(db, "collection").mockImplementation(((
        name: string,
      ) => {
        const found = collection(name);
        if (name === "floodDays")
          found.updateOne = () => Promise.reject(new Error("no database"));
        return found;
      }) as typeof db.collection);
      try {
        await expect(run(LATER, { [TODAY]: closed })).rejects.toThrow(
          "no database",
        );
      } finally {
        broken.mockRestore();
      }
      expect(await floods().distinct("lastSeenAt")).toEqual([LATER]);
      expect(await days().findOne({ _id: TODAY })).toMatchObject({
        readAt: AT,
      });
      expect(await current(LATER)).toHaveLength(2);
    });

    it("stores floods unplaced when the streets can't be loaded", async () => {
      const streets = spyOn(place, "loadStreets").mockRejectedValue(
        new Error("no streets"),
      );
      try {
        expect(await run(AT, { [TODAY]: both })).toMatchObject({
          ok: true,
          floods: 2,
        });
      } finally {
        streets.mockRestore();
      }
      const { items } = await loadFloods(db, AT);
      expect(items.map((f) => f.place)).toEqual([
        { precision: "none" },
        { precision: "none" },
      ]);
      expect(await days().findOne({ _id: TODAY })).toMatchObject({
        readAt: AT,
        placeVersion: 0,
      });
    });

    it("keeps places already found when the streets can't be loaded", async () => {
      await run(AT, { [TODAY]: only(ENDED) });
      const streets = spyOn(place, "loadStreets").mockRejectedValue(
        new Error("no streets"),
      );
      try {
        await run(LATER, { [TODAY]: only(ENDED) });
      } finally {
        streets.mockRestore();
      }
      const [flood] = (await loadFloods(db, LATER)).items;
      expect(flood?.place.precision).toBe("intersection");
    });
  });

  describe("yesterday", () => {
    const YESTERDAY = TODAY;
    const NEXT = "2026-12-17";
    const MIDNIGHT_15 = new Date("2026-12-17T03:15:00Z");
    const NOON_15 = new Date("2026-12-17T15:15:00Z");
    beforeEach(() => history(YESTERDAY));

    it("is read again after midnight, and only its open floods return", async () => {
      await run(AT, { [YESTERDAY]: both });
      const { fetcher, asked } = cge({ [YESTERDAY]: both });
      expect(await collectFloods(db, MIDNIGHT_15, fetcher)).toEqual({
        ok: true,
        floods: 0,
        filled: 0,
      });
      expect(asked).toEqual([NEXT, YESTERDAY]);
      expect(await current(MIDNIGHT_15)).toEqual(["RUA VITÓRIA"]);
      // Past 24 hours nobody knows, but it mustn't look as if it were over.
      expect(await current(NOON_15)).toEqual(["RUA VITÓRIA"]);
    });

    it("keeps a heavy day's open floods until the next day ends", async () => {
      await run(AT, { [YESTERDAY]: heavy });
      const { fetcher, asked } = cge({ [YESTERDAY]: heavy });
      for (const [time, phase] of [
        ["2026-12-17T03:30:00Z", "active"], // 00:30
        ["2026-12-17T15:15:00Z", "unknown"], // 12:15
        ["2026-12-18T02:50:00Z", "unknown"], // 23:50
      ] as const) {
        const now = new Date(time);
        asked.length = 0;
        expect((await collectFloods(db, now, fetcher)).ok).toBe(true);
        expect(asked).toEqual([NEXT, YESTERDAY]);
        const { items, status } = await loadFloods(db, now);
        expect(status.failing).toBe(false);
        expect(items.map((f) => floodPhase(f, now.getTime()))).toEqual(
          Array(17).fill(phase),
        );
      }
      const dayAfter = new Date("2026-12-18T03:05:00Z");
      asked.length = 0;
      await collectFloods(db, dayAfter, fetcher);
      expect(asked).toEqual(["2026-12-18", NEXT]);
      expect(await current(dayAfter)).toEqual([]);
    });

    it("stores an end that CGE gives in the afternoon", async () => {
      await run(NOON_15, { [YESTERDAY]: both });
      const afternoon = new Date("2026-12-17T18:00:00Z");
      const { fetcher, asked } = cge({ [YESTERDAY]: closed });
      await collectFloods(db, afternoon, fetcher);
      expect(asked).toEqual([NEXT, YESTERDAY]);
      expect(await floods().findOne({ _id: OPEN_ID })).toMatchObject({
        open: false,
        endsAt: new Date("2026-12-16T21:30:00Z"),
      });
      expect(await current(afternoon)).toEqual([]);
      asked.length = 0;
      await collectFloods(db, new Date("2026-12-17T18:15:00Z"), fetcher);
      expect(asked).toEqual([NEXT]);
    });

    it("isn't read again from noon on, with none open", async () => {
      await run(MIDNIGHT_15);
      const { fetcher, asked } = cge();
      await collectFloods(db, new Date("2026-12-17T14:45:00Z"), fetcher);
      expect(asked).toEqual([NEXT, YESTERDAY]);
      asked.length = 0;
      await collectFloods(db, NOON_15, fetcher);
      expect(asked).toEqual([NEXT]);
    });

    it("is read again after noon while one of its floods is open", async () => {
      const late = only(OPEN).replace("De 09:00 a", "De 22:00 a");
      const quarterTo = new Date("2026-12-17T14:45:00Z");
      await run(quarterTo, { [YESTERDAY]: late });
      expect(await current(quarterTo)).toEqual(["RUA VITÓRIA"]);

      const { fetcher, asked } = cge({
        [YESTERDAY]: close(late, "22:00", "12:05"),
      });
      expect(await collectFloods(db, NOON_15, fetcher)).toEqual({
        ok: true,
        floods: 0,
        filled: 0,
      });
      expect(asked).toEqual([NEXT, YESTERDAY]);
      expect(await current(NOON_15)).toEqual([]);

      asked.length = 0;
      await collectFloods(db, new Date("2026-12-17T15:30:00Z"), fetcher);
      expect(asked).toEqual([NEXT]);
    });

    it("reports the source only once it has been read", async () => {
      await run(MIDNIGHT_15, { [YESTERDAY]: null });
      const next = new Date("2026-12-17T03:30:00Z");
      const { fetcher } = cge({ [NEXT]: only(ENDED) });
      let during: Awaited<ReturnType<typeof loadFloods>> | undefined;
      const watched = (async (url: string) => {
        if (url.endsWith("16/12/2026")) during = await loadFloods(db, next);
        return fetcher(url);
      }) as unknown as typeof fetch;
      await collectFloods(db, next, watched);
      expect(during?.items).toHaveLength(1);
      expect(during?.status).toEqual({
        lastSuccessAt: MIDNIGHT_15.toISOString(),
        failing: true,
      });
      expect((await loadFloods(db, next)).status).toEqual({
        lastSuccessAt: next.toISOString(),
        failing: false,
      });
    });

    it("fails the run when it can't be read, after storing today", async () => {
      await run(AT, { [YESTERDAY]: both });
      const pages = { [NEXT]: only(ENDED), [YESTERDAY]: null };
      expect(await run(MIDNIGHT_15, pages)).toEqual({
        ok: false,
        floods: 1,
        filled: 0,
      });
      expect((await loadFloods(db, MIDNIGHT_15)).status).toEqual({
        lastSuccessAt: MIDNIGHT_15.toISOString(),
        failing: true,
      });
      expect(await current(MIDNIGHT_15)).toEqual([
        "R DOMINGOS MARCHETTI",
        "RUA VITÓRIA",
      ]);
      // No 24-hour wait: the next run tries again.
      const { fetcher, asked } = cge({ [YESTERDAY]: both });
      const next = new Date("2026-12-17T03:30:00Z");
      expect((await collectFloods(db, next, fetcher)).ok).toBe(true);
      expect(asked).toEqual([NEXT, YESTERDAY]);
      expect((await loadFloods(db, next)).status.failing).toBe(false);
    });

    it("is filled in after noon if the morning's reads all failed", async () => {
      await run(MIDNIGHT_15, { [YESTERDAY]: null });
      const { fetcher, asked } = cge();
      expect(await collectFloods(db, NOON_15, fetcher)).toMatchObject({
        ok: true,
        filled: 1,
      });
      expect(asked).toEqual([NEXT, YESTERDAY]);
    });

    it("isn't read when today fails", async () => {
      const { fetcher, asked } = cge({ [NEXT]: null });
      await collectFloods(db, MIDNIGHT_15, fetcher);
      expect(asked).toEqual([NEXT, NEXT]);
    });
  });

  describe("past days", () => {
    const SIX = [15, 14, 13, 12, 11, 10].map((d) => `2026-12-${d}`);

    it("fills in 6 a run, one at a time, newest first", async () => {
      const { fetcher, asked } = cge({ "2026-12-14": both });
      let open = 0;
      const oneAtATime = (async (url: string) => {
        expect(++open).toBe(1);
        await Bun.sleep(1);
        open--;
        return fetcher(url);
      }) as unknown as typeof fetch;
      expect(await collectFloods(db, AT, oneAtATime)).toEqual({
        ok: true,
        floods: 0,
        filled: 6,
      });
      expect(asked).toEqual([TODAY, ...SIX]);
      expect(await days().findOne({ _id: "2026-12-14" })).toEqual({
        _id: "2026-12-14",
        readAt: AT,
        count: 2,
        placeVersion: place.PLACE_VERSION,
        failedAt: null,
      });
      expect(await current(AT)).toEqual([]);
      asked.length = 0;
      await collectFloods(db, LATER, fetcher);
      expect(asked.slice(0, 2)).toEqual([TODAY, "2026-12-09"]);
    });

    it("starts the day before yesterday while yesterday is read again", async () => {
      const { fetcher, asked } = cge();
      const morning = new Date("2026-12-16T03:15:00Z");
      expect((await collectFloods(db, morning, fetcher)).filled).toBe(6);
      expect(asked).toEqual([TODAY, ...SIX, "2026-12-09"]);
    });

    it("stops at 2025-01-01", async () => {
      const { fetcher, asked } = cge();
      const early = new Date("2025-01-03T18:00:00Z");
      expect((await collectFloods(db, early, fetcher)).filled).toBe(2);
      expect(asked).toEqual(["2025-01-03", "2025-01-02", "2025-01-01"]);
    });

    it("reads a day again if it was last read before it ended", async () => {
      await history(TODAY);
      const set = (_id: string, readAt: string) =>
        days().updateOne({ _id }, { $set: { readAt: new Date(readAt) } });
      await set("2026-12-10", "2026-12-11T02:50:00Z"); // 23:50 that day
      await set("2026-12-11", "2026-12-12T03:00:00Z"); // midnight
      const { fetcher, asked } = cge();
      await collectFloods(db, AT, fetcher);
      expect(asked).toEqual([TODAY, "2026-12-10"]);
    });

    it("skips a day that fails, and waits 24 hours to retry it", async () => {
      const pages: Record<string, string | null> = { "2026-12-14": null };
      const first = cge(pages);
      expect(await collectFloods(db, AT, first.fetcher)).toEqual({
        ok: true,
        floods: 0,
        filled: 5,
      });
      // One attempt.
      expect(first.asked).toEqual([TODAY, ...SIX]);
      expect(await days().findOne({ _id: "2026-12-14" })).toMatchObject({
        readAt: null,
        failedAt: AT,
      });
      expect(await source()).toMatchObject({ lastError: null });

      const second = cge(pages);
      const soon = new Date(AT.getTime() + 3 * HOUR_MS);
      await collectFloods(db, soon, second.fetcher);
      expect(second.asked).not.toContain("2026-12-14");

      const third = cge();
      const nextDay = new Date(AT.getTime() + 24 * HOUR_MS);
      await collectFloods(db, nextDay, third.fetcher);
      expect(third.asked).toContain("2026-12-14");
      expect(await days().findOne({ _id: "2026-12-14" })).toMatchObject({
        readAt: nextDay,
        failedAt: null,
      });
    });

    it("never takes today's page for a past day", async () => {
      const stuck = (async () =>
        new Response(dated(both, TODAY))) as unknown as typeof fetch;
      expect(await collectFloods(db, AT, stuck)).toEqual({
        ok: true,
        floods: 2,
        filled: 0,
      });
      expect(await days().distinct("_id", { readAt: { $ne: null } })).toEqual([
        TODAY,
      ]);
      expect(await floods().distinct("day")).toEqual([TODAY]);
    });

    it("places a day again when the placing has improved", async () => {
      await history(TODAY);
      await days().updateOne(
        { _id: "2026-03-02" },
        { $set: { placeVersion: place.PLACE_VERSION - 1 } },
      );
      const { fetcher, asked } = cge({ "2026-03-02": both });
      await collectFloods(db, AT, fetcher);
      expect(asked).toEqual([TODAY, "2026-03-02"]);
      expect(await days().findOne({ _id: "2026-03-02" })).toMatchObject({
        placeVersion: place.PLACE_VERSION,
      });
    });

    it("waits 24 hours to read a day again without streets", async () => {
      await history("2026-12-15");
      // None open: it would be read again anyway.
      const pages = { "2026-12-15": only(ENDED) };
      const streets = spyOn(place, "loadStreets").mockRejectedValue(
        new Error("no streets"),
      );
      const first = cge(pages);
      const second = cge(pages);
      try {
        await collectFloods(db, AT, first.fetcher);
        await collectFloods(db, LATER, second.fetcher);
      } finally {
        streets.mockRestore();
      }
      expect(first.asked).toEqual([TODAY, "2026-12-15"]);
      expect(second.asked).toEqual([TODAY]);
      expect(await days().findOne({ _id: "2026-12-15" })).toMatchObject({
        readAt: AT,
        placeVersion: 0,
      });
      const third = cge({ ...pages, [TODAY]: dry });
      await collectFloods(db, new Date("2026-12-17T20:00:00Z"), third.fetcher);
      expect(third.asked).toContain("2026-12-15");
      expect(await days().findOne({ _id: "2026-12-15" })).toMatchObject({
        placeVersion: place.PLACE_VERSION,
      });
    });
  });

  it("names a district it doesn't know once a run", async () => {
    await history(TODAY);
    const page = both.replaceAll("São Miguel Paulista", "Vila Nova");
    const twice = page.replaceAll("Casa Verde", "Vila Nova");
    await run(AT, { [TODAY]: twice });
    expect(log.mock.calls).toEqual([['CGE: unknown district "Vila Nova"']]);
    await run(LATER, { [TODAY]: twice });
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("takes an old cached page for a failed read", async () => {
    await history(TODAY);
    const { fetcher } = cge({ [TODAY]: both });
    const cached = (async (url: string) => {
      const res = await fetcher(url);
      res.headers.set("Age", "2701");
      return res;
    }) as unknown as typeof fetch;
    expect((await collectFloods(db, AT, cached)).ok).toBe(false);
    expect(await source()).toMatchObject({
      lastSuccessAt: null,
      lastError: `CGE ${TODAY}: cached 45 min ago`,
    });
  });

  it("takes an old copy of a past day, if it was made after that day", async () => {
    const { fetcher } = cge();
    /** AT is 17 hours into the day: 41 after the end of the 14th. */
    const copies: Record<string, number> = { "14": 40, "13": 66 };
    const cached = (async (url: string) => {
      const res = await fetcher(url);
      const day = new URL(url).searchParams.get("dataBusca")?.slice(0, 2) ?? "";
      const hours = copies[day];
      if (hours) res.headers.set("Age", String(hours * 3600));
      return res;
    }) as unknown as typeof fetch;
    expect((await collectFloods(db, AT, cached)).ok).toBe(true);
    const days = db.collection<FloodDayDoc>("floodDays");
    expect((await days.findOne({ _id: "2026-12-14" }))?.readAt).toEqual(AT);
    // Made an hour before the 13th ended: its last floods may be missing.
    expect((await days.findOne({ _id: "2026-12-13" }))?.readAt).toBeNull();
  });

  describe("when CGE is slow", () => {
    const MORNING = new Date("2026-12-16T03:15:00Z");
    const YESTERDAY = "2026-12-15";
    let clock: ReturnType<typeof spyOn>;
    let skipped = 0;
    beforeEach(() => {
      const real = performance.now.bind(performance);
      skipped = 0;
      clock = spyOn(performance, "now").mockImplementation(
        () => real() + skipped,
      );
    });
    afterEach(() => clock.mockRestore());

    /** A run where each request takes this long. */
    async function slowRun(ms: number) {
      const { fetcher, asked } = cge();
      const slow = (async (url: string) => {
        skipped += ms;
        return fetcher(url);
      }) as unknown as typeof fetch;
      return { result: await collectFloods(db, MORNING, slow), asked };
    }

    it("fills in nothing after 10 seconds", async () => {
      const { result, asked } = await slowRun(4_000);
      expect(result).toEqual({ ok: true, floods: 0, filled: 1 });
      expect(asked).toEqual([TODAY, YESTERDAY, "2026-12-14"]);
    });

    it("still reads yesterday after 11 seconds", async () => {
      const { result, asked } = await slowRun(11_000);
      expect(result).toEqual({ ok: true, floods: 0, filled: 0 });
      expect(asked).toEqual([TODAY, YESTERDAY]);
    });

    it("reports yesterday's skipped read in the afternoon too", async () => {
      await run(MORNING, { [YESTERDAY]: only(OPEN) });
      const { fetcher, asked } = cge();
      const slow = (async (url: string) => {
        skipped += 26_000;
        return fetcher(url);
      }) as unknown as typeof fetch;
      expect((await collectFloods(db, AT, slow)).ok).toBe(false);
      expect(asked).toEqual([TODAY]);
      expect(await source()).toMatchObject({
        lastError: `CGE ${YESTERDAY}: not read, out of time`,
      });
    });

    it("fails the run if yesterday can't start within 25 seconds", async () => {
      const { result, asked } = await slowRun(26_000);
      expect(result).toEqual({ ok: false, floods: 0, filled: 0 });
      expect(asked).toEqual([TODAY]);
      expect(await source()).toMatchObject({
        lastSuccessAt: MORNING,
        lastError: `CGE ${YESTERDAY}: not read, out of time`,
      });
    });
  });

  it("is empty before the first run", async () => {
    expect(await loadFloods(db, AT)).toEqual({
      status: { lastSuccessAt: null, failing: false },
      items: [],
    });
  });
});
