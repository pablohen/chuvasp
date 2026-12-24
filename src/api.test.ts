import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  spyOn,
} from "bun:test";
import { closeDb } from "~/lib/db.server";
import type { FloodDayDoc, FloodDoc } from "./features/floods/collect.server";
import { DAY_MS, dayOf } from "./features/floods/days";
import { PLACE_VERSION } from "./features/floods/place";
import level1 from "./features/levels/fixtures/levels-1h.json";
import level3 from "./features/levels/fixtures/levels-3h.json";
import level24 from "./features/levels/fixtures/levels-24h.json";
import type { StationDoc } from "./features/rain/collect.server";
import rain1 from "./features/rain/fixtures/sibh-1h.json";
import rain6 from "./features/rain/fixtures/sibh-6h.json";
import rain24 from "./features/rain/fixtures/sibh-24h.json";
import { NowResponseSchema } from "./features/rain/schemas";
import { Route as Collect } from "./routes/api.collect";
import { Route as Now } from "./routes/api.now";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const handler = (route: unknown, method: "GET" | "POST") =>
  (route as { options: { server: { handlers: Record<string, Handler> } } })
    .options.server.handlers[method] as Handler;

const LEVELS: Record<string, unknown> = { 1: level1, 3: level3, 24: level24 };
const RAIN: Record<string, unknown> = {
  1: rain1,
  6: rain6,
  24: rain24,
  // INMET's windows, 3 hours longer.
  4: rain1,
  9: rain6,
  27: rain24,
};
const dryPage = await Bun.file(
  new URL("./features/floods/fixtures/dry.html", import.meta.url),
).text();
const SECRET = "test-secret";
const collect = (secret = SECRET) =>
  handler(
    Collect,
    "POST",
  )({
    request: new Request("http://localhost/api/collect", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    }),
  });
const now = () =>
  handler(Now, "GET")({ request: new Request("http://localhost/api/now") });

describe("API errors", () => {
  const env = { ...process.env };
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = SECRET;
    delete process.env.MONGODB_URI;
  });
  afterEach(async () => {
    log.mockRestore();
    await closeDb();
    for (const key of ["CRON_SECRET", "MONGODB_URI", "MONGODB_DB"])
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
  });

  it("refuses to collect without the secret", async () => {
    expect((await collect("wrong")).status).toBe(401);
  });

  it("answers 503, never cached, without a database", async () => {
    expect((await collect()).status).toBe(503);
    const res = await now();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  describe.skipIf(!process.env.MONGODB_TEST_URI)("collecting", () => {
    let web: ReturnType<typeof spyOn>;
    beforeEach(() => {
      process.env.MONGODB_URI = env.MONGODB_TEST_URI;
      process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
      // Noon in Brasília, when there are past days' rain to read.
      setSystemTime(new Date(`${dayOf(Date.now())}T15:00:00Z`));
    });
    afterEach(async () => {
      setSystemTime();
      web.mockRestore();
      const { getDb } = await import("~/lib/db.server");
      await (await getDb()).dropDatabase();
    });
    const serve = (answer: (url: string) => Response) => {
      web = spyOn(globalThis, "fetch").mockImplementation((async (
        url: string,
      ) => answer(String(url))) as unknown as typeof fetch);
    };

    /** Marks the days `collectRainDays` would read as already read. */
    const storeRainDays = async () => {
      const { getDb } = await import("~/lib/db.server");
      await (
        await getDb()
      )
        .collection<{ _id: string }>("rainDays")
        .insertMany(
          [1, 2].map((ago) => ({ _id: dayOf(Date.now() - ago * DAY_MS) })),
        );
    };

    it("answers 502 when every source is down", async () => {
      serve(() => new Response("", { status: 500 }));
      const res = await collect();
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        rain: { ok: false, stations: 0 },
        levels: { ok: false, stations: 0 },
        warnings: { inmet: { ok: false }, cemaden: { ok: false } },
        floods: { ok: false, floods: 0, filled: 0 },
        rainDays: { ok: false, day: dayOf(Date.now() - DAY_MS) },
        floodRain: { ok: true, day: null },
      });
    });

    /** What each source sends when it works. CGE's page is for a dry day. */
    const working = (url: string) => {
      const stamp = new Date().toISOString();
      const atualizado = `${stamp.slice(8, 10)}-${stamp.slice(5, 7)}-${stamp.slice(0, 4)} ${stamp.slice(11, 19)} UTC`;
      const query = new URL(url).searchParams;
      if (url.includes("inmet")) return Response.json({ hoje: [], futuro: [] });
      if (url.includes("cemaden"))
        return Response.json({ alertas: [], atualizado });
      if (url.includes("cgesp"))
        return new Response(
          dryPage.replace("15/07/2026", query.get("dataBusca") ?? ""),
        );
      const hours = query.get("hours");
      return Response.json(
        query.get("station_type_id") === "1"
          ? LEVELS[hours ?? ""]
          : RAIN[hours ?? ""],
      );
    };

    it("answers 200 when every source works", async () => {
      await storeRainDays();
      serve(working);
      const res = await collect();
      expect(await res.json()).toMatchObject({
        rain: { ok: true },
        levels: { ok: true },
        warnings: { inmet: { ok: true }, cemaden: { ok: true } },
        floods: { ok: true, floods: 0, filled: 6 },
        rainDays: { ok: true, day: null },
        floodRain: { ok: true, day: null },
      });
      expect(res.status).toBe(200);
    });

    it("answers 200 when only a past day's rain fails", async () => {
      // The day's windows are decimals of an hour.
      serve((url) =>
        /hours=\d+\./.test(url)
          ? new Response("", { status: 500 })
          : working(url),
      );
      const res = await collect();
      expect(await res.json()).toMatchObject({
        rainDays: { ok: false, day: dayOf(Date.now() - DAY_MS) },
      });
      expect(res.status).toBe(200);
    });

    it("answers 200 when only the rain near past floods fails", async () => {
      await storeRainDays();
      const { getDb } = await import("~/lib/db.server");
      const db = await getDb();
      const day = dayOf(Date.now() - 10 * DAY_MS);
      const readAt = new Date(Date.now() - DAY_MS);
      await db.collection<FloodDayDoc>("floodDays").insertOne({
        _id: day,
        readAt,
        count: 1,
        placeVersion: PLACE_VERSION,
        failedAt: null,
      });
      await db.collection<FloodDoc>("floods").insertOne({
        _id: `${day}|R A`,
        day,
        zone: "Zona Norte",
        district: "Casa Verde",
        street: "R A",
        direction: null,
        reference: null,
        startsAt: new Date(`${day}T15:00:00Z`),
        endsAt: null,
        open: false,
        passable: false,
        place: { precision: "intersection", at: [-46.6, -23.5] },
        lastSeenAt: readAt,
      });
      await db.collection<StationDoc>("stations").insertOne({
        _id: "near",
        name: "Estação",
        owner: "SAISP",
        city: "São Paulo",
        lat: -23.5,
        lon: -46.6,
        gap: 10,
        lastAt: readAt,
      });
      serve((url) =>
        url.includes("station_prefix_ids")
          ? new Response("", { status: 500 })
          : working(url),
      );
      const res = await collect();
      expect(await res.json()).toMatchObject({
        rainDays: { ok: true },
        floodRain: { ok: false, day },
      });
      expect(res.status).toBe(200);
    });

    it("answers 502 when only CGE fails, with the others stored", async () => {
      serve((url) =>
        url.includes("cgesp")
          ? new Response("", { status: 500 })
          : working(url),
      );
      const res = await collect();
      expect(res.status).toBe(502);
      expect(await res.json()).toMatchObject({
        rain: { ok: true },
        levels: { ok: true },
        warnings: { inmet: { ok: true }, cemaden: { ok: true } },
        floods: { ok: false, floods: 0, filled: 0 },
      });
      const stored = NowResponseSchema.parse(await (await now()).json());
      expect(stored.snapshotAt).not.toBeNull();
      expect(stored.stations).not.toBeEmpty();
      expect(stored.levels?.status.failing).toBe(false);
      expect(stored.warnings?.inmet.failing).toBe(false);
      expect(stored.floods).toEqual({
        status: { lastSuccessAt: null, failing: true },
        items: [],
      });
    });

    it("keeps the sources that work when another fails", async () => {
      serve((url) =>
        url.includes("inmet")
          ? Response.json({ hoje: [], futuro: [] })
          : new Response("", { status: 500 }),
      );
      const res = await collect();
      expect(res.status).toBe(502);
      expect(await res.json()).toMatchObject({
        rain: { ok: false },
        warnings: { inmet: { ok: true }, cemaden: { ok: false } },
      });
    });
  });
});
