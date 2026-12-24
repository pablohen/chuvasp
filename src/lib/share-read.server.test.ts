import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { type Db, MongoClient } from "mongodb";
import { shareRead } from "./share-read.server";

const T = Date.parse("2026-12-24T15:00:00Z");
const at = (ms: number) => new Date(T + ms);
// Never connected: only the reads below would use it.
const client = new MongoClient("mongodb://localhost:1");
const db = client.db("one");

/** Counts its reads, and answers each when told to. */
function source() {
  const reads: { resolve: (n: number) => void; reject: (e: Error) => void }[] =
    [];
  const read = shareRead(
    (_db: Db, _now: Date) =>
      new Promise<number>((resolve, reject) => {
        reads.push({ resolve, reject });
      }),
  );
  return { reads, read };
}

describe("shareRead", () => {
  it("makes one read for calls at the same time and just after", async () => {
    const { reads, read } = source();
    const both = [read(db, at(0)), read(db, at(5))];
    reads[0]?.resolve(1);
    expect(await Promise.all(both)).toEqual([1, 1]);
    expect(await read(db, at(59_999))).toBe(1);
    expect(reads).toHaveLength(1);
  });

  it("reads again after 60 s, counted from the read's start", async () => {
    const { reads, read } = source();
    const first = read(db, at(0));
    const second = read(db, at(60_000));
    reads[1]?.resolve(2);
    expect(await second).toBe(2);
    // A slow old read must not come back over the new one.
    reads[0]?.resolve(1);
    expect(await first).toBe(1);
    expect(await read(db, at(60_001))).toBe(2);
    expect(reads).toHaveLength(2);
  });

  it("reads again when the clock was set back", () => {
    const { reads, read } = source();
    void read(db, at(0));
    void read(db, at(-1));
    expect(reads).toHaveLength(2);
  });

  it("keeps no failure", async () => {
    const { reads, read } = source();
    const both = [read(db, at(0)), read(db, at(1))];
    reads[0]?.reject(new Error("down"));
    for (const one of both) await expect(one).rejects.toThrow("down");
    const next = read(db, at(2));
    reads[1]?.resolve(2);
    expect(await next).toBe(2);
    expect(reads).toHaveLength(2);
  });

  it("keeps the new copy when an older read fails late", async () => {
    const { reads, read } = source();
    const old = read(db, at(0));
    const next = read(db, at(60_000));
    reads[1]?.resolve(2);
    await next;
    reads[0]?.reject(new Error("late"));
    await expect(old).rejects.toThrow("late");
    expect(await read(db, at(60_001))).toBe(2);
    expect(reads).toHaveLength(2);
  });

  describe("with a read that hangs", () => {
    /** The real time, which goes on while the callers' `now` may stand still. */
    let elapsed = 0;
    let clock: ReturnType<typeof spyOn>;
    beforeEach(() => {
      elapsed = 0;
      clock = spyOn(performance, "now").mockImplementation(() => elapsed);
    });
    afterEach(() => clock.mockRestore());

    it("shares it for 5 s, then one new read", async () => {
      const { reads, read } = source();
      void read(db, at(0));
      elapsed = 4_999;
      void read(db, at(0));
      expect(reads).toHaveLength(1);
      elapsed = 5_000;
      const later = [read(db, at(0)), read(db, at(1))];
      expect(reads).toHaveLength(2);
      reads[1]?.resolve(2);
      expect(await Promise.all(later)).toEqual([2, 2]);
    });

    it("keeps the new copy, however the old read ends", async () => {
      for (const fails of [false, true]) {
        elapsed = 0;
        const { reads, read } = source();
        const stuck = read(db, at(0));
        elapsed = 5_000;
        const next = read(db, at(5_000));
        if (fails) {
          reads[0]?.reject(new Error("late"));
          await expect(stuck).rejects.toThrow("late");
        } else {
          reads[0]?.resolve(1);
          // Whoever waited still gets it.
          expect(await stuck).toBe(1);
        }
        reads[1]?.resolve(2);
        expect(await read(db, at(5_001))).toBe(2);
        expect(await next).toBe(2);
        expect(reads).toHaveLength(2);
      }
    });

    it("keeps a slow one that ended for 60 s from its start", async () => {
      const { reads, read } = source();
      const slow = read(db, at(0));
      elapsed = 8_000;
      reads[0]?.resolve(1);
      await slow;
      expect(await read(db, at(59_999))).toBe(1);
      expect(reads).toHaveLength(1);
      void read(db, at(60_000));
      expect(reads).toHaveLength(2);
    });
  });

  it("keeps databases apart, and knows one by its name", () => {
    const { reads, read } = source();
    void read(client.db("one"), at(0));
    // `client.db()` gives a new object each time.
    void read(client.db("one"), at(0));
    expect(reads).toHaveLength(1);
    void read(client.db("two"), at(0));
    void read(new MongoClient("mongodb://localhost:1").db("one"), at(0));
    expect(reads).toHaveLength(3);
  });
});
