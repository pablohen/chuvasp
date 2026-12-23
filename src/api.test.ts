import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { closeDb } from "~/lib/db.server";
import level1 from "./features/levels/fixtures/levels-1h.json";
import level3 from "./features/levels/fixtures/levels-3h.json";
import level24 from "./features/levels/fixtures/levels-24h.json";
import rain1 from "./features/rain/fixtures/sibh-1h.json";
import rain6 from "./features/rain/fixtures/sibh-6h.json";
import rain24 from "./features/rain/fixtures/sibh-24h.json";
import { Route as Collect } from "./routes/api.collect";
import { Route as Now } from "./routes/api.now";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const handler = (route: unknown, method: "GET" | "POST") =>
  (route as { options: { server: { handlers: Record<string, Handler> } } })
    .options.server.handlers[method] as Handler;

const LEVELS: Record<string, unknown> = { 1: level1, 3: level3, 24: level24 };
const RAIN: Record<string, unknown> = { 1: rain1, 6: rain6, 24: rain24 };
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
    });
    afterEach(async () => {
      web.mockRestore();
      const { getDb } = await import("~/lib/db.server");
      await (await getDb()).dropDatabase();
    });
    const serve = (answer: (url: string) => Response) => {
      web = spyOn(globalThis, "fetch").mockImplementation((async (
        url: string,
      ) => answer(String(url))) as unknown as typeof fetch);
    };

    it("answers 502 when every source is down", async () => {
      serve(() => new Response("", { status: 500 }));
      const res = await collect();
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        rain: { ok: false, stations: 0 },
        levels: { ok: false, stations: 0 },
        warnings: { inmet: { ok: false }, cemaden: { ok: false } },
      });
    });

    it("answers 200 when every source works", async () => {
      const stamp = new Date().toISOString();
      const atualizado = `${stamp.slice(8, 10)}-${stamp.slice(5, 7)}-${stamp.slice(0, 4)} ${stamp.slice(11, 19)} UTC`;
      serve((url) => {
        if (url.includes("inmet"))
          return Response.json({ hoje: [], futuro: [] });
        if (url.includes("cemaden"))
          return Response.json({ alertas: [], atualizado });
        const query = new URL(url).searchParams;
        const hours = query.get("hours");
        return Response.json(
          query.get("station_type_id") === "1"
            ? LEVELS[hours ?? ""]
            : RAIN[hours ?? ""],
        );
      });
      const res = await collect();
      expect(await res.json()).toMatchObject({
        rain: { ok: true },
        levels: { ok: true },
        warnings: { inmet: { ok: true }, cemaden: { ok: true } },
      });
      expect(res.status).toBe(200);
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
