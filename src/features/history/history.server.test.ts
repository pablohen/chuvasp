import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
} from "bun:test";
import type { Db } from "mongodb";
import { HistoryResponseSchema } from "~/features/rain/schemas";
import { openTestDb } from "~/lib/test-db";
import level from "./fixtures/level.json";
import rain from "./fixtures/rain.json";
import { loadHistory } from "./history.server";

const NOW = new Date("2026-12-23T20:47:12.000Z");
const answering = (body: unknown, status = 200) =>
  mock(async (_url: string) => Response.json(body, { status }));
const as = (fetcher: unknown) => fetcher as typeof fetch;

describe.skipIf(!process.env.MONGODB_TEST_URI)("loadHistory", () => {
  let db: Db;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ db, drop } = await openTestDb());
  });
  afterAll(() => drop());
  beforeEach(async () => {
    await db.dropDatabase();
    await db
      .collection<{ _id: string }>("stations")
      .insertOne({ _id: "33706" });
    await db.collection<{ _id: string }>("levels").insertOne({ _id: "26" });
  });

  it("reads a rain station", async () => {
    const fetcher = answering(rain);
    const got = await loadHistory(db, "33706", NOW, as(fetcher));
    expect(HistoryResponseSchema.parse(got)).toMatchObject({
      id: "33706",
      kind: "rain",
    });
    expect(got?.points.at(-1)?.value).toBe(1.3);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("33706");
  });

  it("moves INMET's hours, stamped 3 hours early, to their real time", async () => {
    await db
      .collection<{ _id: string; early: boolean }>("stations")
      .insertOne({ _id: "174", early: true });
    const fetcher = answering({
      measurements: [{ date: "2026/12/23 17", value: 4.2 }],
    });
    const got = await loadHistory(db, "174", NOW, as(fetcher));
    expect(got?.points).toHaveLength(24);
    expect(got?.points.at(-1)).toEqual({
      at: "2026-12-23T20:00:00.000Z",
      value: 4.2,
    });
    const url = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(url.searchParams.get("end_date")).toBe("2026-12-23T17:47:12.000Z");
  });

  it("reads a level station", async () => {
    const got = await loadHistory(db, "26", NOW, as(answering(level)));
    expect(got?.kind).toBe("level");
    expect(got?.points[0]?.value).toBe(0);
  });

  it("turns the stations that send metres into centimetres", async () => {
    await db.collection<{ _id: string }>("levels").insertOne({ _id: "33578" });
    const metres = {
      measurements: [
        { date: "2026/12/23 19", value: 744.78 },
        { date: "2026/12/23 20", value: 745.8 },
      ],
    };
    const got = await loadHistory(db, "33578", NOW, as(answering(metres)));
    expect(got?.points.at(-1)?.value).toBe(102);
  });

  it("returns null for an unknown station, without asking SIBH", async () => {
    const fetcher = answering(rain);
    expect(await loadHistory(db, "1", NOW, as(fetcher))).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("throws when SIBH fails", async () => {
    await expect(
      loadHistory(db, "26", NOW, as(answering({}, 500))),
    ).rejects.toThrow("HTTP 500");
  });
});
