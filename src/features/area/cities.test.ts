import { describe, expect, it } from "bun:test";
import { METRO_CITIES } from "../rain/metro";
import { CITIES, cityNamed, isMetro, isNearCity } from "./cities";

const inRegion = (region: string) =>
  [...CITIES.values()].filter((c) => c.region === region);

describe("CITIES", () => {
  it("has every city of the state, each in one region", () => {
    expect(CITIES.size).toBe(645);
    expect(inRegion("santos")).toHaveLength(11);
    expect(inRegion("campinas")).toHaveLength(87);
    expect(inRegion("araraquara")).toHaveLength(26);
    expect(CITIES.get("3509502")?.region).toBe("campinas");
    expect(CITIES.get("3538709")).toMatchObject({
      name: "Piracicaba",
      region: "campinas",
    });
    expect(CITIES.get("3548500")?.region).toBe("santos");
  });

  it("keeps the metro area's 39 cities as a region", () => {
    expect([...CITIES.keys()].filter(isMetro).sort()).toEqual(
      [...METRO_CITIES.keys()].sort(),
    );
    expect(isMetro("3304557")).toBe(false);
  });
});

describe("cityNamed", () => {
  it("finds a city by its whole name", () => {
    expect(cityNamed("São Paulo")?.code).toBe("3550308");
    expect(cityNamed("Curitiba")).toBeUndefined();
  });
});

describe("isNearCity", () => {
  it("tells a position that can't be the city's", () => {
    // SIBH's station 14949, 33 km north of the city it names.
    expect(isNearCity("3548708", { lat: -23.3639, lon: -46.4678 })).toBe(false);
    expect(isNearCity("3550308", { lat: -23.55, lon: -46.63 })).toBe(true);
    expect(isNearCity("3304557", { lat: -22.9, lon: -43.2 })).toBe(false);
  });
});
