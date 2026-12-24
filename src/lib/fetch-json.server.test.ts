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

  it("can be told not to try again", async () => {
    const { fetcher, calls } = answering(500);
    await expect(fetchJson("http://x.test/", "X", fetcher, 1)).rejects.toThrow(
      /^X: HTTP 500$/,
    );
    expect(calls).toHaveLength(1);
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

  it("stops reading a page that is far too long", async () => {
    let sent = 0;
    let cancelled = false;
    const chunk = new Uint8Array(64 * 1024).fill(97);
    const fetcher = (async () =>
      new Response(
        new ReadableStream({
          pull(stream) {
            // Ends by itself at 16 MB.
            if (sent >= 16 * 1024 * 1024) return stream.close();
            sent += chunk.length;
            stream.enqueue(chunk);
          },
          cancel() {
            cancelled = true;
          },
        }),
      )) as unknown as typeof fetch;
    await expect(fetchText("http://x.test/", "X", fetcher, 1)).rejects.toThrow(
      /^X: page over 3 MB$/,
    );
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(4 * 1024 * 1024);
  });

  it("keeps a letter split between two chunks", async () => {
    const bytes = new TextEncoder().encode("RUA VITÓRIA");
    const fetcher = (async () =>
      new Response(
        new ReadableStream({
          start(stream) {
            for (const byte of bytes) stream.enqueue(new Uint8Array([byte]));
            stream.close();
          },
        }),
      )) as unknown as typeof fetch;
    expect(await fetchText("http://x.test/", "X", fetcher)).toBe("RUA VITÓRIA");
  });

  it("refuses a page that a cache has held for too long", async () => {
    const aged = (age?: string) =>
      fetchText(
        "http://x.test/",
        "X",
        (async () =>
          new Response("page", {
            headers: age === undefined ? {} : { Age: age },
          })) as unknown as typeof fetch,
        1,
        2700,
      );
    await expect(aged("2701")).rejects.toThrow(/^X: cached 45 min ago$/);
    for (const age of [undefined, "0", "2700", "", "old", "-1", "9999, 1"])
      expect(await aged(age)).toBe("page");
  });
});
