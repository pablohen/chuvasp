import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { floodDayQuery, refreshEvery, resultOf } from "./use-flood-history";

const NOW = Date.parse("2026-12-24T02:30:00Z");
const DAY = "2026-12-23";
const body = {
  day: DAY,
  generatedAt: "2026-12-24T02:30:00.000Z",
  readAt: null,
  items: [],
};

describe("a day's query", () => {
  let fetched: ReturnType<typeof spyOn>;
  let client: QueryClient;
  afterEach(() => {
    fetched.mockRestore();
    client.clear();
  });

  /** Answers with each status in turn; returns the query once it settles. */
  async function load(...statuses: number[]) {
    let calls = 0;
    fetched = spyOn(globalThis, "fetch").mockImplementation((async () =>
      Response.json(body, {
        status: statuses[calls++] ?? statuses.at(-1),
      })) as unknown as typeof fetch);
    client = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    const observer = new QueryObserver(client, floodDayQuery(DAY, NOW));
    await observer.refetch();
    return {
      observer,
      now: () => resultOf(observer.getCurrentResult()),
      calls: () => calls,
    };
  }

  it("reports a failed load, after a second try", async () => {
    const { now, calls } = await load(503);
    expect(now().error?.message).toBe("HTTP 503");
    expect(now().missing).toBe(false);
    expect(now().data).toBeUndefined();
    expect(calls()).toBe(2);
  });

  it("tells a day the server doesn't have, without a second try", async () => {
    const { now, calls } = await load(404);
    expect(now().missing).toBe(true);
    expect(calls()).toBe(1);
  });

  it("keeps the data when a later load fails", async () => {
    const { observer, now } = await load(200, 404);
    expect(now().data).toEqual(body);
    await observer.refetch();
    expect(now().data).toEqual(body);
    expect(now().error).toBeNull();
    expect(now().missing).toBe(false);
  });

  it("stops asking for a day the server doesn't have", async () => {
    const { observer } = await load(404);
    const every = () =>
      refreshEvery(DAY, observer.getCurrentQuery().state, NOW);
    expect(every()).toBe(false);
    client.clear();
    const kept = await load(200, 404);
    await kept.observer.refetch();
    // What was already shown goes on being refreshed.
    expect(refreshEvery(DAY, kept.observer.getCurrentQuery().state, NOW)).toBe(
      60_000,
    );
    client.clear();
    const failed = await load(503);
    expect(
      refreshEvery(DAY, failed.observer.getCurrentQuery().state, NOW),
    ).toBe(60_000);
  });

  it("refreshes today and yesterday, and no other day", () => {
    const every = (day: string) => floodDayQuery(day, NOW).refetchInterval;
    expect(every("2026-12-23")).toBe(60_000);
    expect(every("2026-12-22")).toBe(60_000);
    expect(every("2026-12-21")).toBe(false);
  });
});
