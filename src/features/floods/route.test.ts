import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  spyOn,
} from "bun:test";
import { closeDb, getDb } from "~/lib/db.server";
import { Route as DayRoute } from "~/routes/api.floods.$day";
import { Route as HistoryRoute } from "~/routes/api.floods.index";
import type { FloodDayDoc } from "./collect.server";
import {
  FloodDayResponseSchema,
  FloodHistoryResponseSchema,
} from "./history-schemas";

type Handler = (ctx: {
  params: { day: string };
  request: Request;
}) => Promise<Response>;
const handler = (route: unknown) =>
  (route as { options: { server: { handlers: { GET: Handler } } } }).options
    .server.handlers.GET;
const list = (query = "") =>
  handler(HistoryRoute)({
    params: { day: "" },
    request: new Request(`http://localhost/api/floods${query}`),
  });
const one = (day: string, query = "") =>
  handler(DayRoute)({
    params: { day },
    request: new Request(`http://localhost/api/floods/${day}${query}`),
  });

const SHORT = "public, max-age=60, s-maxage=60";
const LONG = "public, max-age=60, s-maxage=3600";

describe("GET /api/floods and /api/floods/:day", () => {
  const env = { ...process.env };
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    // 23:30 on 2026-12-23 in Brasília.
    setSystemTime(new Date("2026-12-24T02:30:00Z"));
    delete process.env.MONGODB_URI;
  });
  afterEach(async () => {
    setSystemTime();
    log.mockRestore();
    await closeDb();
    for (const key of ["MONGODB_URI", "MONGODB_DB"])
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
  });

  it("refuses a query, which would get around the CDN's cache", async () => {
    for (const res of [await list("?x=1"), await one("2026-12-16", "?x=1")]) {
      expect(res.status).toBe(400);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("answers 404 outside the history, without a database", async () => {
    for (const day of ["2026-13-45", "2026-2-3", "2026-12-24", "2024-12-31"]) {
      const res = await one(day);
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(log).not.toHaveBeenCalled();
  });

  it("answers 503, never cached, without a database", async () => {
    for (const res of [await list(), await one("2026-12-16")]) {
      expect(res.status).toBe(503);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it.skipIf(!process.env.MONGODB_TEST_URI)(
    "caches settled days for an hour, and the rest for a minute",
    async () => {
      process.env.MONGODB_URI = env.MONGODB_TEST_URI;
      process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
      const db = await getDb();
      try {
        await db.collection<FloodDayDoc>("floodDays").insertMany(
          [
            // Last read at 23:30 on the day itself.
            { _id: "2026-12-19", readAt: new Date("2026-12-20T02:30:00Z") },
            { _id: "2026-12-21", readAt: new Date() },
            { _id: "2026-12-22", readAt: new Date() },
            { _id: "2026-12-23", readAt: new Date() },
          ].map((read) => ({
            ...read,
            count: 0,
            placeVersion: 1,
            failedAt: null,
          })),
        );

        const all = await list();
        expect(all.status).toBe(200);
        expect(all.headers.get("Cache-Control")).toBe(SHORT);
        expect(
          FloodHistoryResponseSchema.parse(await all.json()).coverage.read,
        ).toBe(4);

        for (const [day, cache] of [
          ["2026-12-23", SHORT], // Today.
          ["2026-12-22", SHORT], // Yesterday can still change.
          ["2026-12-21", LONG],
          ["2026-12-20", SHORT], // Not read yet.
          ["2026-12-19", SHORT], // Will be read again.
        ] as const) {
          const res = await one(day);
          expect(res.status).toBe(200);
          expect(res.headers.get("Cache-Control")).toBe(cache);
          const body = FloodDayResponseSchema.parse(await res.json());
          expect(body.day).toBe(day);
          expect(body.generatedAt).toBe("2026-12-24T02:30:00.000Z");
          expect(body.readAt === null).toBe(day === "2026-12-20");
        }
      } finally {
        await db.dropDatabase();
      }
    },
  );
});
