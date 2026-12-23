import { describe, expect, it } from "bun:test";
import { fetchJson, fetchText } from "./fetch-json.server";

/** Answers with each status in turn, then 200. */
function answering(...statuses: number[]) {
  const calls: string[] = [];
  const fetcher = (async (url: string) => {
    calls.push(url);
    const status = statuses.shift() ?? 200;
    return Response.json({ status }, { status });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("fetchJson", () => {
  it("tries once more after an error", async () => {
    const { fetcher, calls } = answering(500);
    expect(await fetchJson("http://x.test/", "X", fetcher)).toEqual({
      status: 200,
    });
    expect(calls).toHaveLength(2);
  });

  it("names the source when both attempts fail", async () => {
    const { fetcher, calls } = answering(500, 500);
    await expect(fetchJson("http://x.test/", "X", fetcher)).rejects.toThrow(
      "X: HTTP 500",
    );
    expect(calls).toHaveLength(2);
  });
});

describe("fetchText", () => {
  it("tries once more after an error", async () => {
    const { fetcher, calls } = answering(500);
    expect(await fetchText("http://x.test/", "X", fetcher)).toBe(
      '{"status":200}',
    );
    expect(calls).toHaveLength(2);
  });

  it("names the source when both attempts fail", async () => {
    const { fetcher, calls } = answering(500, 502);
    await expect(fetchText("http://x.test/", "X", fetcher)).rejects.toThrow(
      /^X: HTTP 502$/,
    );
    expect(calls).toHaveLength(2);
  });

  it("can be told not to try again", async () => {
    const { fetcher, calls } = answering(500);
    await expect(fetchText("http://x.test/", "X", fetcher, 1)).rejects.toThrow(
      /^X: HTTP 500$/,
    );
    expect(calls).toHaveLength(1);
  });

  it("names the source when the request itself fails", async () => {
    const fetcher = (async () => {
      throw new Error("connection reset");
    }) as unknown as typeof fetch;
    await expect(fetchText("http://x.test/", "X", fetcher)).rejects.toThrow(
      /^X: connection reset$/,
    );
  });
});
