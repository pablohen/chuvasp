import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import {
  createServerEntry,
  getResponseStatus,
} from "@tanstack/react-start/server";
import { closeDb, getDb } from "~/lib/db.server";
import { fetchCity, loadCityPage } from "./load";
import type { CityResponse } from "./schemas";

/** Runs the loader as the server does, inside a request. */
async function load(slug: string) {
  let data: CityResponse | null | undefined;
  let status: number | undefined;
  await createServerEntry({
    fetch: async () => {
      data = await loadCityPage(slug);
      status = getResponseStatus();
      return new Response();
    },
  }).fetch(new Request(`http://localhost/cities/${slug}`));
  return { data, status };
}

describe("loadCityPage on the server", () => {
  const env = { ...process.env };
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    delete process.env.MONGODB_URI;
  });
  afterEach(async () => {
    log.mockRestore();
    await closeDb();
    for (const key of ["MONGODB_URI", "MONGODB_DB"])
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
  });

  it("sets 503 and has no data without a database", async () => {
    expect(await load("campinas")).toEqual({ data: null, status: 503 });
    expect(log).toHaveBeenCalled();
  });

  it.skipIf(!process.env.MONGODB_TEST_URI)("reads the city", async () => {
    process.env.MONGODB_URI = env.MONGODB_TEST_URI;
    process.env.MONGODB_DB = `chuvasp_test_${crypto.randomUUID().slice(0, 8)}`;
    const db = await getDb();
    try {
      const { data, status } = await load("campinas");
      expect(status).toBe(200);
      expect(data?.snapshotAt).toBeNull();
      expect(data?.stations).toEqual([]);
    } finally {
      await db.dropDatabase();
    }
  });
});

describe("fetchCity", () => {
  const answer = (response: Response) =>
    spyOn(globalThis, "fetch").mockImplementation(
      (async () => response) as unknown as typeof fetch,
    );
  const city: CityResponse = {
    generatedAt: "2026-12-22T21:00:00.000Z",
    snapshotAt: null,
    sources: [],
    stations: [],
    nearest: [],
  };

  it("asks the API", async () => {
    const fetched = answer(Response.json(city));
    try {
      expect(await fetchCity("campinas")).toEqual(city);
      expect(fetched.mock.calls[0]?.[0]).toBe("/api/cities/campinas");
    } finally {
      fetched.mockRestore();
    }
  });

  it("takes an error or a strange answer as a failure", async () => {
    for (const response of [
      Response.json(city, { status: 503 }),
      Response.json({ stations: [] }),
    ]) {
      const fetched = answer(response);
      try {
        await expect(fetchCity("campinas")).rejects.toThrow();
      } finally {
        fetched.mockRestore();
      }
    }
  });
});
