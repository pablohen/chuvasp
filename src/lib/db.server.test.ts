import { afterAll, describe, expect, it } from "bun:test";
import { closeDb, getDb } from "./db.server";

describe.skipIf(!process.env.MONGODB_TEST_URI)("getDb", () => {
  afterAll(closeDb);

  it("pings, and reuses one client", async () => {
    process.env.MONGODB_URI = process.env.MONGODB_TEST_URI;
    const db = await getDb();
    expect((await db.command({ ping: 1 })).ok).toBe(1);
    expect((await getDb()).client).toBe(db.client);
  });
});
