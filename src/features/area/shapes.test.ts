import { describe, expect, it } from "bun:test";
import { CITIES } from "./cities";
import { cityAt, loadCityShapes } from "./shapes";

const shapes = await loadCityShapes();

describe("cityAt", () => {
  it("has a border for every city", () => {
    expect(Object.keys(shapes).sort()).toEqual([...CITIES.keys()].sort());
  });

  it("finds the city around a point", () => {
    expect(cityAt(shapes, { lat: -22.906, lon: -47.061 })).toBe("3509502");
    expect(cityAt(shapes, { lat: -22.315, lon: -49.061 })).toBe("3506003");
  });

  it("gives null outside the state and at sea", () => {
    expect(cityAt(shapes, { lat: -22.9, lon: -43.2 })).toBeNull();
    expect(cityAt(shapes, { lat: -24.5, lon: -45.5 })).toBeNull();
  });
});
