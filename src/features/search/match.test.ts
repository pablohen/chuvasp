import { describe, expect, it } from "bun:test";
import metroCities from "../rain/metro-cities.json";
import { METRO_CITIES } from "../rain/metro";
import type { LevelStation, Station } from "../rain/schemas";
import {
  cityBounds,
  isSearchable,
  matchItems,
  type SearchItem,
  searchItems,
  stationPatch,
} from "./match";

const place = (id: string, name: string, city: string) => ({
  id,
  name,
  owner: "SAISP",
  city,
  lat: -23.55,
  lon: -46.63,
  gap: 10,
  lastAt: "2026-12-23T20:30:00.000Z",
});
const rain = (id: string, name: string, city = "São Paulo"): Station => ({
  ...place(id, name, city),
  h1: null,
  h6: null,
  h24: null,
});
const level = (id: string, name: string, city = "São Paulo"): LevelStation => ({
  ...place(id, name, city),
  trend: null,
  changeCm: null,
});
const names = (items: SearchItem[]) => items.map((i) => i.name);
const find = (
  query: string,
  stations: Station[],
  levels: LevelStation[] = [],
) => matchItems(searchItems(stations, levels), query);

describe("searchItems", () => {
  it("lists the 39 cities, rain stations and level stations", () => {
    const items = searchItems(
      [rain("1", "Mooca")],
      [level("2", "Osasco (Rio Tietê)", "Osasco")],
    );
    expect(items.filter((i) => i.kind === "city")).toHaveLength(39);
    expect(items).toContainEqual({
      kind: "city",
      code: "3550308",
      name: "São Paulo",
    });
    expect(items).toContainEqual({
      kind: "rain",
      id: "1",
      name: "Mooca",
      city: "São Paulo",
    });
    // Without the city repeated in the name.
    expect(items).toContainEqual({
      kind: "level",
      id: "2",
      name: "Rio Tietê",
      city: "Osasco",
    });
  });
});

it("trims the spaces some names come with", () => {
  const items = searchItems([rain("1", "São Paulo ( Jardim Vera Cruz )")], []);
  expect(names(items)).toContain("Jardim Vera Cruz");
});

describe("matchItems", () => {
  const market = rain("1", "São Paulo (Rio Tamanduateí - Mercado Municipal)");

  it("ignores accents, case and punctuation, in any word order", () => {
    for (const query of [
      "tamanduatei mercado",
      "MERCADO, Tamanduateí",
      "tamanduateí-mercado",
    ])
      expect(names(find(query, [market]))).toEqual([
        "Rio Tamanduateí - Mercado Municipal",
      ]);
  });

  it("finds a code typed with or without its hyphen", () => {
    const stations = [rain("1", "F-36 - Rio Juqueri", "Caieiras")];
    for (const query of ["f-36", "f36", "F 36"])
      expect(find(query, stations)).toHaveLength(1);
  });

  it("needs every word, in the name or the city", () => {
    expect(find("mercado sao paulo", [market])).toHaveLength(1);
    expect(find("mercado osasco", [market])).toEqual([]);
  });

  it("returns nothing for fewer than 2 letters", () => {
    for (const query of ["", " ", "s", " s ", "s-", "´"]) {
      expect(isSearchable(query)).toBe(false);
      expect(find(query, [market])).toEqual([]);
    }
    expect(isSearchable("sa")).toBe(true);
  });

  it("puts name starts first, then word starts, then the rest", () => {
    const stations = [
      rain("1", "Amoroso"),
      rain("2", "Vila Moro"),
      rain("3", "Morumbi"),
      rain("4", "Moro"),
    ];
    expect(names(find("moro", stations))).toEqual([
      "Moro",
      "Vila Moro",
      "Amoroso",
    ]);
  });

  it("puts cities before stations within a tie, then sorts in pt-BR", () => {
    const stations = [
      rain("1", "Osasco Zona Sul", "Osasco"),
      rain("2", "Osasco Água", "Osasco"),
      rain("3", "Osasco Centro", "Osasco"),
    ];
    expect(names(find("osasco", stations))).toEqual([
      "Osasco",
      "Osasco Água",
      "Osasco Centro",
      "Osasco Zona Sul",
    ]);
  });

  it("finds the city of São Paulo first", () => {
    const [first] = find("sao paulo", [rain("1", "São Paulo - Aeroporto")]);
    expect(first).toEqual({ kind: "city", code: "3550308", name: "São Paulo" });
  });

  it("stops at 8 results, or at the limit given", () => {
    const items = searchItems(
      Array.from({ length: 20 }, (_, i) => rain(`${i}`, `Mooca ${i}`)),
      [],
    );
    expect(matchItems(items, "mooca")).toHaveLength(8);
    expect(matchItems(items, "mooca", 3)).toHaveLength(3);
  });
});

describe("cityBounds", () => {
  it("has the 39 cities, inside the metro box", () => {
    expect(Object.keys(metroCities).sort()).toEqual(
      [...METRO_CITIES.keys()].sort(),
    );
    for (const code of METRO_CITIES.keys()) {
      const [west, south, east, north] = cityBounds(code)!;
      expect(west).toBeGreaterThan(-47.25);
      expect(south).toBeGreaterThan(-24.1);
      expect(east).toBeLessThan(-45.65);
      expect(north).toBeLessThan(-23.15);
      expect(west).toBeLessThan(east);
      expect(south).toBeLessThan(north);
    }
  });

  it("surrounds the city's centre", () => {
    const [west, south, east, north] = cityBounds("3534401")!; // Osasco
    expect(west).toBeLessThan(-46.79);
    expect(east).toBeGreaterThan(-46.79);
    expect(south).toBeLessThan(-23.53);
    expect(north).toBeGreaterThan(-23.53);
  });

  it("gives null for an unknown code", () => {
    expect(cityBounds("3304557")).toBeNull();
    expect(cityBounds("toString")).toBeNull();
  });
});

describe("stationPatch", () => {
  it("opens a station, with the levels layer for a river", () => {
    const at = { name: "Rio Tietê", city: "Guarulhos" };
    expect(stationPatch({ kind: "rain", id: "1", ...at })).toEqual({
      station: "1",
    });
    expect(stationPatch({ kind: "level", id: "2", ...at })).toEqual({
      station: "2",
      levels: true,
    });
  });
});
