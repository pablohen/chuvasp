import type { Db, MongoClient } from "mongodb";

/** How old a shared result may get. */
const MAX_AGE_MS = 60_000;

type Copy<T> = { at: number; result: Promise<T> };

/**
 * `read`, with one result per database for every request that this server gets
 * within 60 s, those at the same time included: the free cluster limits what
 * is read from it. A failure isn't kept. Callers must not change the result,
 * and it must not depend on the visitor.
 */
export function shareRead<T>(read: (db: Db, now: Date) => Promise<T>) {
  // By client and name: `client.db()` gives a new object each time.
  const clients = new WeakMap<MongoClient, Map<string, Copy<T>>>();
  return (db: Db, now: Date): Promise<T> => {
    const copies = clients.get(db.client) ?? new Map<string, Copy<T>>();
    clients.set(db.client, copies);
    const name = db.databaseName;
    const last = copies.get(name);
    // Negative when the clock was set back: the real age isn't known.
    const age = last ? now.getTime() - last.at : -1;
    if (last && age >= 0 && age < MAX_AGE_MS) return last.result;

    const copy = { at: now.getTime(), result: read(db, now) };
    copies.set(name, copy);
    copy.result.catch(() => {
      if (copies.get(name) === copy) copies.delete(name);
    });
    return copy.result;
  };
}
