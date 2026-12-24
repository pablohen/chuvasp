import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { closeDb, getDb } from "~/lib/db.server";
import { Route } from "~/routes/api.cities.$slug";
import { CityResponseSchema } from "./schemas";

type Handler = (ctx: {
  params: { slug: string };
  request: Request;
}) => Promise<Response>;
const get = (slug: string, query = "") =>
  (
    Route as unknown as {
      options: { server: { handlers: { GET: Handler } } };
    }
  ).options.server.handlers.GET({
    params: { slug },
    request: new Request(`http://localhost/api/cities/${slug}${query}`),
  });

describe("GET /api/cities/:slug", () => {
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

  it("refuses a query, which would get around the CDN's cache", async () => {
    const res = await get("sao-paulo", "?x=1");
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 404 for an unknown city, without a database", async () => {
    for (const slug of ["curitiba", "SAO-PAULO", "3550308"]) {
      const res = await get(slug);
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(log).not.toHaveBeenCalled();
  });

  it("answers 503, never cached, without a database", async () => {
    const res = await get("sao-paulo");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it.skipIf(!process.env.MONGODB_TEST_URI)(
    "is cached 3 minutes by the CDN and one by the browser",
    async () => {
      process.env.MONGODB_URI = env.MONGODB_TEST_URI;
      process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
      const db = await getDb();
      try {
        const res = await get("sao-paulo");
        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe(
          "public, max-age=60, s-maxage=180",
        );
        const body = CityResponseSchema.parse(await res.json());
        expect(body.stations).toEqual([]);
        expect(body.nearest).toEqual([]);
        expect(body.snapshotAt).toBeNull();
      } finally {
        await db.dropDatabase();
      }
    },
  );
});
