import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { CITIES } from "./cities";
import { citiesNear, type CityShapes, loadCityShapes } from "./shapes";

const shapes: CityShapes = await Bun.file("public/city-shapes.json").json();

describe("loadCityShapes", () => {
  const fetched = spyOn(globalThis, "fetch");
  const answer = (status: number) =>
    fetched.mockImplementation((async () =>
      Response.json(shapes, { status })) as unknown as typeof fetch);
  afterEach(() => fetched.mockRestore());

  it("tries again after a failure, then keeps the borders", async () => {
    // A stalled download, whose time runs out.
    const timeout = spyOn(AbortSignal, "timeout");
    timeout.mockImplementation(() => AbortSignal.abort(new Error("late")));
    fetched.mockImplementation((async (_url: string, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return Response.json({});
    }) as unknown as typeof fetch);
    await expect(loadCityShapes()).rejects.toThrow("late");
    timeout.mockRestore();
    answer(500);
    await expect(loadCityShapes()).rejects.toThrow("HTTP 500");
    answer(200);
    expect(Object.keys(await loadCityShapes())).toHaveLength(645);
    await loadCityShapes();
    expect(fetched).toHaveBeenCalledTimes(3);
  });
});

describe("citiesNear", () => {
  const near = (lat: number, lon: number) =>
    citiesNear(shapes, { lat, lon }, 2);

  it("has a border for every city", () => {
    expect(Object.keys(shapes).sort()).toEqual([...CITIES.keys()].sort());
  });

  it("finds the city around a point", () => {
    expect(near(-22.906, -47.061)).toEqual(["3509502"]);
    expect(near(-22.315, -49.061)).toEqual(["3506003"]);
  });

  it("adds those whose border is close: the borders are simplified", () => {
    // In São Paulo, 700 m from São Caetano do Sul.
    const [first, ...others] = near(-23.607, -46.585);
    expect(first).toBe("3550308");
    expect(others).toContain("3548807");
    // Beside the water in Santos.
    expect(near(-23.971, -46.333)[0]).toBe("3548500");
  });

  it("gives none outside the state and at sea", () => {
    expect(near(-22.9, -43.2)).toEqual([]);
    expect(near(-24.5, -45.5)).toEqual([]);
  });
});
