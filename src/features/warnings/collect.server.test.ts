import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Db } from "mongodb";
import type { SourceDoc } from "~/features/rain/collect.server";
import { openTestDb } from "~/lib/test-db";
import {
  collectWarnings,
  loadWarnings,
  type WarningDoc,
} from "./collect.server";
import alert from "./fixtures/cemaden-alert.json";
import inmet from "./fixtures/inmet.json";

const AT = new Date("2026-12-23T20:45:00Z");
const LATER = new Date("2026-12-23T21:00:00Z");
const NONE = { hoje: [], futuro: [] };
const atualizado = "23-12-2026 20:48:02 UTC";
const cemaden = { ...alert, atualizado };
const BOTH = ["cemaden:3890", "inmet:28955", "inmet:28963"];

/** Serves these bodies; a null one is an HTTP 500. */
function feeds(inmetBody: unknown, cemadenBody: unknown): typeof fetch {
  return (async (url: string) => {
    const body = url.includes("inmet") ? inmetBody : cemadenBody;
    return body === null
      ? new Response("oops", { status: 500 })
      : Response.json(body);
  }) as unknown as typeof fetch;
}

describe.skipIf(!process.env.MONGODB_TEST_URI)("collectWarnings", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeEach(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterEach(() => drop());

  const docs = () => db.collection<WarningDoc>("warnings");
  const current = async () =>
    (await loadWarnings(db)).items.map((w) => w.id).sort();

  it("survives an older run finishing after a newer one", async () => {
    await collectWarnings(db, LATER, feeds(inmet, cemaden));
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    expect(await current()).toEqual(BOTH);
    expect((await loadWarnings(db)).inmet.lastSuccessAt).toBe(
      LATER.toISOString(),
    );
    expect(await docs().findOne({ _id: "inmet:28963" })).toMatchObject({
      lastSeenAt: LATER,
    });
  });

  it("knows whether the last reads covered the whole state", async () => {
    expect((await loadWarnings(db)).statewide).toBe(false);
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    expect((await loadWarnings(db)).statewide).toBe(true);
    // A version from before the whole state, after a rollback.
    await db
      .collection<SourceDoc>("sources")
      .updateOne({ _id: "inmet" }, { $max: { lastSuccessAt: LATER } });
    expect((await loadWarnings(db)).statewide).toBe(false);
  });

  it("stores what both sources sent", async () => {
    expect(await collectWarnings(db, AT, feeds(inmet, cemaden))).toEqual({
      inmet: { ok: true },
      cemaden: { ok: true },
    });
    expect(await docs().findOne({ _id: "inmet:28963" })).toMatchObject({
      event: "Tempestade",
      startsAt: new Date("2026-12-23T12:00:00Z"),
      firstSeenAt: AT,
      lastSeenAt: AT,
    });
    const loaded = await loadWarnings(db);
    expect(loaded.inmet).toEqual({
      lastSuccessAt: AT.toISOString(),
      failing: false,
    });
    expect(loaded.items.find((w) => w.source === "cemaden")).toEqual({
      id: "cemaden:3890",
      source: "cemaden",
      event: "Movimentos de Massa",
      severity: 1,
      severityLabel: "Moderado",
      cities: ["3516408"],
      startsAt: "2026-12-15T02:08:03.459Z",
      endsAt: null,
      firstSeenAt: AT.toISOString(),
      risks: [],
    });
    expect(await current()).toEqual(BOTH);
  });

  it("keeps the first sighting on later runs", async () => {
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    await collectWarnings(db, LATER, feeds(inmet, cemaden));
    expect(await docs().countDocuments()).toBe(3);
    expect(await docs().findOne({ _id: "inmet:28963" })).toMatchObject({
      firstSeenAt: AT,
      lastSeenAt: LATER,
    });
  });

  it("updates an alert whose level changed in place", async () => {
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    const raised = {
      atualizado,
      alertas: [
        {
          ...alert.alertas[0],
          evento: "Risco Hidrológico - Alto",
          nivel: "Alto",
        },
      ],
    };
    await collectWarnings(db, LATER, feeds(inmet, raised));
    const { items } = await loadWarnings(db);
    expect(items.filter((w) => w.source === "cemaden")).toEqual([
      expect.objectContaining({
        event: "Risco Hidrológico",
        severity: 2,
        severityLabel: "Alto",
        firstSeenAt: AT.toISOString(),
      }),
    ]);
  });

  it("drops a warning gone from the next read, but keeps its document", async () => {
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    await collectWarnings(db, LATER, feeds(NONE, cemaden));
    expect(await current()).toEqual(["cemaden:3890"]);
    expect(await docs().countDocuments()).toBe(3);
  });

  it("keeps the last list of a source that fails, and updates the other", async () => {
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    const run = await collectWarnings(
      db,
      LATER,
      feeds(null, { alertas: [], atualizado }),
    );
    expect(run).toEqual({ inmet: { ok: false }, cemaden: { ok: true } });
    expect(await current()).toEqual(["inmet:28955", "inmet:28963"]);
    const loaded = await loadWarnings(db);
    expect(loaded.inmet).toEqual({
      lastSuccessAt: AT.toISOString(),
      failing: true,
    });
    expect(loaded.cemaden).toEqual({
      lastSuccessAt: LATER.toISOString(),
      failing: false,
    });
    expect(
      await db.collection<SourceDoc>("sources").findOne({ _id: "inmet" }),
    ).toMatchObject({ lastError: "INMET: HTTP 500" });
  });

  it("treats a stale Cemaden feed as a failure", async () => {
    const run = await collectWarnings(db, AT, feeds(inmet, alert));
    expect(run).toEqual({ inmet: { ok: true }, cemaden: { ok: false } });
    expect((await loadWarnings(db)).cemaden).toEqual({
      lastSuccessAt: null,
      failing: true,
    });
  });

  it("never loses warnings between writing them and the source's status", async () => {
    await collectWarnings(db, AT, feeds(inmet, cemaden));
    await docs().updateMany(
      { source: "inmet" },
      { $set: { lastSeenAt: LATER } },
    );
    expect(await current()).toEqual(BOTH);
  });

  it("is empty before the first run", async () => {
    const never = { lastSuccessAt: null, failing: false };
    expect(await loadWarnings(db)).toEqual({
      inmet: never,
      cemaden: never,
      statewide: false,
      items: [],
    });
  });
});
