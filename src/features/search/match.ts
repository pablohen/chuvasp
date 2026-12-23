import metroCities from "../rain/metro-cities.json";
import { METRO_CITIES } from "../rain/metro";
import type { LevelStation, RainSearch, Station } from "../rain/schemas";
import { shortName } from "../rain/view";

export type SearchItem =
  | { kind: "city"; code: string; name: string }
  | { kind: "rain" | "level"; id: string; name: string; city: string };

const LIMIT = 8;
const MIN_LETTERS = 2;
const BY_NAME = new Intl.Collator("pt-BR", { numeric: true });

const CITIES: SearchItem[] = [...METRO_CITIES].map(([code, name]) => ({
  kind: "city",
  code,
  name,
}));

/** Lower-case words without accents, with punctuation read as spaces. */
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Everything the search box can find. */
export function searchItems(
  stations: Station[],
  levels: LevelStation[],
): SearchItem[] {
  const toItem =
    (kind: "rain" | "level") =>
    ({ id, name, city }: Station | LevelStation): SearchItem => ({
      kind,
      id,
      name: shortName(name, city).trim(),
      city,
    });
  return [
    ...CITIES,
    ...stations.map(toItem("rain")),
    ...levels.map(toItem("level")),
  ];
}

/** Whether the text is long enough to search for. */
export function isSearchable(query: string): boolean {
  return normalize(query).replaceAll(" ", "").length >= MIN_LETTERS;
}

/** 0 when the name starts with the query, 1 when a word does, 2 otherwise. */
function rank(name: string, query: string): number {
  if (name.startsWith(query)) return 0;
  return name.includes(` ${query}`) ? 1 : 2;
}

/** The items with every word of the query in their name or city, best first. */
export function matchItems(
  items: SearchItem[],
  query: string,
  limit = LIMIT,
): SearchItem[] {
  if (!isSearchable(query)) return [];
  const wanted = normalize(query);
  const words = wanted.split(" ");
  return items
    .flatMap((item) => {
      const name = normalize(item.name);
      const city = item.kind === "city" ? "" : normalize(item.city);
      // The last part finds "F-36" from "f36".
      const text = `${name} ${city} ${normalize(item.name.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ""))}`;
      return words.every((word) => text.includes(word))
        ? [{ item, rank: rank(name, wanted) }]
        : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(b.item.kind === "city") - Number(a.item.kind === "city") ||
        BY_NAME.compare(a.item.name, b.item.name),
    )
    .slice(0, limit)
    .map(({ item }) => item);
}

/** A municipality's box, from IBGE's mesh rounded to 3 decimals. */
export function cityBounds(
  code: string,
): [west: number, south: number, east: number, north: number] | null {
  if (!METRO_CITIES.has(code)) return null;
  const points = (metroCities as Record<string, number[][][]>)[code]?.flat();
  if (!points?.length) return null;
  const lons = points.map((p) => p[0] as number);
  const lats = points.map((p) => p[1] as number);
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
}

/** The URL change that opens a found station. */
export function stationPatch(
  item: Exclude<SearchItem, { kind: "city" }>,
): Pick<RainSearch, "station" | "levels"> {
  return item.kind === "level"
    ? { station: item.id, levels: true }
    : { station: item.id };
}
