import { describe, expect, it } from "bun:test";
import {
  CITIES,
  cityBySlug,
  cityNamed,
  citySlug,
  isMetro,
  isNearCity,
  middleOf,
} from "./cities";

const METRO =
  "3503901 3505708 3506607 3509007 3509205 3510609 3513009 3513801 3515004 3515103 3515707 3516309 3516408 3518305 3518800 3522208 3522505 3523107 3525003 3526209 3528502 3529401 3530607 3534401 3539103 3539806 3543303 3544103 3545001 3546801 3547304 3547809 3548708 3548807 3549953 3550308 3552502 3552809 3556453".split(
    " ",
  );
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
    expect([...CITIES.keys()].filter(isMetro).sort()).toEqual(METRO);
    expect(isMetro("3304557")).toBe(false);
  });
});

describe("cityNamed", () => {
  it("finds a city by its whole name", () => {
    expect(cityNamed("São Paulo")?.code).toBe("3550308");
    expect(cityNamed("Curitiba")).toBeUndefined();
  });
});

describe("citySlug", () => {
  it("writes a name for a URL", () => {
    expect(citySlug("São Paulo")).toBe("sao-paulo");
    expect(citySlug("Santa Bárbara d'Oeste")).toBe("santa-barbara-doeste");
    expect(citySlug("Embu-Guaçu")).toBe("embu-guacu");
  });

  it("gives each city its own", () => {
    const slugs = [...CITIES.values()].map((c) => citySlug(c.name));
    expect(new Set(slugs).size).toBe(645);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
});

describe("cityBySlug", () => {
  it("finds a city by its exact slug only", () => {
    expect(cityBySlug("sao-paulo")?.code).toBe("3550308");
    expect(cityBySlug("São-Paulo")).toBeUndefined();
    expect(cityBySlug("SAO-PAULO")).toBeUndefined();
    expect(cityBySlug("curitiba")).toBeUndefined();
  });
});

describe("middleOf", () => {
  it("is the middle of the city's box", () => {
    expect(
      middleOf({
        code: "1",
        name: "A",
        region: "campinas",
        bounds: [-48, -24, -46, -22],
      }),
    ).toEqual({ lat: -23, lon: -47 });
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
