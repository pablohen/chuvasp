import { describe, expect, it } from "bun:test";
import type { LevelStation, Station } from "../rain/schemas";
import {
  cityNote,
  isCityMatch,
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
  it("lists the 645 cities, rain stations and level stations", () => {
    const items = searchItems(
      [rain("1", "Mooca")],
      [level("2", "Osasco (Rio Tietê)", "Osasco")],
    );
    expect(items.filter((i) => i.kind === "city")).toHaveLength(645);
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

  it("finds cities anywhere in the state", () => {
    expect(names(find("piracicaba", []))).toEqual(["Piracicaba"]);
    expect(names(find("ribeirao pr", []))[0]).toBe("Ribeirão Preto");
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

describe("cityNote", () => {
  const at = (id: string, city: string, lat: number, lon: number) => ({
    ...rain(id, id, city),
    lat,
    lon,
  });
  const stations = [
    at("far", "Campinas", -22.9, -47.06),
    at("near", "Barretos", -20.55, -48.57),
  ];

  it("says that a city has no station, and which is nearest", () => {
    expect(cityNote("3517901", stations, 1)).toBe(
      "Nenhuma estação de chuva em Guaraci. A mais próxima fica em Barretos, a 48 km.",
    );
  });

  it("says nothing of a city with one, or before the stations load", () => {
    expect(cityNote("3509502", stations, 1)).toBeNull();
    expect(cityNote("3517901", [], 1)).toBeNull();
    expect(cityNote("3304557", stations, 1)).toBeNull();
  });

  it("says when a city's stations report only once a day", () => {
    const daily = { ...at("d", "Guaraci", -20.5, -48.94), gap: 1440 };
    const all = [...stations, daily];
    expect(cityNote("3517901", all, 1)).toBe(
      "Em Guaraci, só há o total de chuva de 24 h. Para períodos menores, a estação mais próxima fica em Barretos, a 48 km.",
    );
    expect(cityNote("3517901", all, 6)).toContain("só há o total de chuva");
    expect(cityNote("3517901", all, 24)).toBeNull();
  });

  it("never names as nearest a station the map doesn't show", () => {
    const daily = { ...at("d", "Olímpia", -20.74, -48.91), gap: 1440 };
    expect(cityNote("3517901", [...stations, daily], 1)).toContain("Barretos");
    expect(cityNote("3517901", [...stations, daily], 24)).toContain("Olímpia");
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

describe("isCityMatch", () => {
  it("finds a city by any part of its name, without accents", () => {
    for (const [name, query] of [
      ["São Paulo", "sao pau"],
      ["São Paulo", "PAULO"],
      ["Santa Bárbara d'Oeste", "doeste"],
      ["Santa Bárbara d'Oeste", "barbara d'oeste"],
      ["Embu-Guaçu", "embu guacu"],
      ["Itu", "i"],
    ] as const)
      expect([name, query, isCityMatch(name, query)]).toEqual([
        name,
        query,
        true,
      ]);
    expect(isCityMatch("Campinas", "sao")).toBe(false);
    expect(isCityMatch("São Paulo", "sao jose")).toBe(false);
  });

  it("keeps every city while there is nothing to search for", () => {
    expect(isCityMatch("Itu", "")).toBe(true);
    expect(isCityMatch("Itu", " - ")).toBe(true);
  });
});
