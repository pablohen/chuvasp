import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { closeDb, getDb } from "~/lib/db.server";
import { Route } from "~/routes/api.now";
import type { StationDoc } from "./collect.server";
import { NowResponseSchema } from "./schemas";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const get = (query = "") =>
  (
    Route as unknown as {
      options: { server: { handlers: { GET: Handler } } };
    }
  ).options.server.handlers.GET({
    request: new Request(`http://localhost/api/now${query}`),
  });

describe("GET /api/now", () => {
  const env = { ...process.env };
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    delete process.env.MONGODB_URI;
  });
  afterEach(async () => {
    log.mockRestore();
    await closeDb();
    for (const key of ["MONGODB_URI", "MONGODB_DB"])
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
  });

  it("answers 503, never cached, without a database", async () => {
    const res = await get("?area=state");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it.skipIf(!process.env.MONGODB_TEST_URI)(
    "gives the state only to tabs that ask for it",
    async () => {
      process.env.MONGODB_URI = env.MONGODB_TEST_URI;
      process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
      const db = await getDb();
      try {
        const station = (_id: string, city: string): StationDoc => ({
          _id,
          name: _id,
          owner: "SAISP",
          city,
          lat: -23,
          lon: -47,
          gap: 10,
          lastAt: new Date(),
        });
        await db
          .collection<StationDoc>("stations")
          .insertMany([station("1", "Osasco"), station("2", "Campinas")]);
        for (const [query, count] of [
          ["", 1],
          ["?area=state", 2],
          ["?area=metro", 1],
          ["?area=x", 1],
        ] as const) {
          const res = await get(query);
          expect(res.headers.get("Cache-Control")).toContain("s-maxage=60");
          const body = NowResponseSchema.parse(await res.json());
          expect(body.stations).toHaveLength(count);
        }
        // The state's answer is shared for 60 s; the other one is read anew.
        await db
          .collection<StationDoc>("stations")
          .insertOne(station("3", "Osasco"));
        for (const [query, count] of [
          ["", 2],
          ["?area=state", 2],
        ] as const) {
          const body = NowResponseSchema.parse(await (await get(query)).json());
          expect(body.stations).toHaveLength(count);
        }
      } finally {
        await db.dropDatabase();
      }
    },
  );
});
