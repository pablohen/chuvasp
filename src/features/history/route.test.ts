import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { HistoryResponseSchema } from "~/features/rain/schemas";
import { closeDb, getDb } from "~/lib/db.server";
import { Route } from "~/routes/api.stations.$id";

type Handler = (ctx: {
  params: { id: string };
  request: Request;
}) => Promise<Response>;
const get = (id: string, query = "") =>
  (
    Route as unknown as {
      options: { server: { handlers: { GET: Handler } } };
    }
  ).options.server.handlers.GET({
    params: { id },
    request: new Request(`http://localhost/api/stations/${id}${query}`),
  });

/** SIBH's row for the current hour. */
const current = () => ({
  date: new Date()
    .toISOString()
    .slice(0, 13)
    .replaceAll("-", "/")
    .replace("T", " "),
  value: 1.25,
});

describe("GET /api/stations/:id", () => {
  const env = { ...process.env };
  let log: ReturnType<typeof spyOn>;
  let sibh: ReturnType<typeof spyOn>;
  const answer = (body: unknown, status = 200) =>
    sibh.mockImplementation((async () =>
      Response.json(body, { status })) as unknown as typeof fetch);

  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    sibh = spyOn(globalThis, "fetch");
    answer({ measurements: [] });
    delete process.env.MONGODB_URI;
  });
  afterEach(async () => {
    sibh.mockRestore();
    log.mockRestore();
    await closeDb();
    for (const key of ["MONGODB_URI", "MONGODB_DB"])
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
  });

  it("refuses a query, which would get around the CDN's cache", async () => {
    const res = await get("26", "?x=1");
    expect(res.status).toBe(400);
    expect(sibh).not.toHaveBeenCalled();
  });

  it("answers 404 to an impossible id, without a database", async () => {
    for (const id of ["", "abc", "1a", "-1", "1.5", "12345678901", "1\n"]) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("answers 502, never cached, without a database", async () => {
    const res = await get("920");
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it.skipIf(!process.env.MONGODB_TEST_URI)(
    "answers 200, 404 and 502 with their cache headers",
    async () => {
      process.env.MONGODB_URI = env.MONGODB_TEST_URI;
      process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
      const db = await getDb();
      try {
        await db
          .collection<{ _id: string }>("stations")
          .insertOne({ _id: "920" });

        answer({ measurements: [current()] });
        const ok = await get("920");
        expect(ok.status).toBe(200);
        expect(ok.headers.get("Cache-Control")).toContain("s-maxage=600");
        const body = HistoryResponseSchema.parse(await ok.json());
        expect(body.points).toHaveLength(24);

        const unknown = await get("921");
        expect(unknown.status).toBe(404);
        expect(unknown.headers.get("Cache-Control")).toBe("no-store");

        answer({}, 500);
        const down = await get("920");
        expect(down.status).toBe(502);
        expect(down.headers.get("Cache-Control")).toBe("no-store");
      } finally {
        await db.dropDatabase();
      }
    },
  );
});
