import { CITIES, middleOf } from "../area/cities";
import type { LevelStation, RainSearch, Station } from "../rain/schemas";
import { nearest, shortName, visibleStations } from "../rain/view";
import type { RainWindow } from "../rain/windows";

export type SearchItem =
  | { kind: "city"; code: string; name: string }
  | { kind: "rain" | "level"; id: string; name: string; city: string };

const LIMIT = 8;
const MIN_LETTERS = 2;
const BY_NAME = new Intl.Collator("pt-BR", { numeric: true });

const CITY_ITEMS: SearchItem[] = [...CITIES.values()].map(({ code, name }) => ({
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
    ...CITY_ITEMS,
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

/** Also finds "F-36" from "f36", and "d'Oeste" from "doeste". */
const searchText = (name: string) =>
  `${normalize(name)} ${normalize(name.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ""))}`;

/** For the list of cities: any text will do, and none matches them all. */
export function isCityMatch(name: string, query: string): boolean {
  const text = searchText(name);
  return normalize(query)
    .split(" ")
    .every((word) => text.includes(word));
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
      const text = `${searchText(item.name)} ${city}`;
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

/**
 * What to say when the map shows no rain station in a chosen city, or null:
 * silence would look like no rain. The distance is from the middle of its box.
 */
export function cityNote(
  code: string,
  all: Station[],
  w: RainWindow,
): string | null {
  const city = CITIES.get(code);
  const stations = visibleStations(all, w);
  if (!city || stations.some((s) => s.city === city.name)) return null;
  const [closest] = nearest(stations, middleOf(city), 1);
  if (!closest) return null;
  const where = `${closest.station.city}, a ${Math.round(closest.km)} km.`;
  if (all.some((s) => s.city === city.name))
    return `Em ${city.name}, só há o total de chuva de 24 h. Para períodos menores, a estação mais próxima fica em ${where}`;
  return `Nenhuma estação de chuva em ${city.name}. A mais próxima fica em ${where}`;
}

/** The URL change that opens a found station. */
export function stationPatch(
  item: Exclude<SearchItem, { kind: "city" }>,
): Pick<RainSearch, "station" | "levels"> {
  return item.kind === "level"
    ? { station: item.id, levels: true }
    : { station: item.id };
}
