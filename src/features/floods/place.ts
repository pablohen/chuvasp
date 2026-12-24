import {
  type Heading,
  headingOf,
  isOneLetterOff,
  isRiverside,
  normalizeStreet,
} from "./names";

/** Where a flood is, as precisely as CGE's text allows. */
export type Place =
  | { precision: "intersection"; at: [number, number] }
  | { precision: "street"; lines: [number, number][][] }
  | { precision: "none" };

/** Raise it to have past days placed again. */
export const PLACE_VERSION = 1;

/** Longitude and latitude in degrees, or metres from ORIGIN. */
type Point = [number, number];
type Box = [west: number, south: number, east: number, north: number];
type Ring = Point[];

/**
 * A street's names, then its pieces. A piece is longitudes and latitudes in
 * 1e-5 degrees, one after the other: the first point, then the difference from
 * each point to the next.
 */
export type StreetData = [names: string[], pieces: number[][]];
/** Each subprefecture's borders in degrees, by its name in capitals. */
export type DistrictData = Record<string, number[][][]>;

type Piece = { points: Point[]; box: Box };
type Street = { raw: number[][]; pieces?: Piece[] };
type Named = { type: string; street: Street };
type District = { rings: Ring[]; box: Box };

export type StreetIndex = {
  byKey: Map<string, Named[]>;
  /** The keys long enough to forgive a letter, by their length. */
  byLength: Map<number, string[]>;
  districts: Map<string, District>;
};

/** Streets this close meet: a bridge has no shared point with the road below. */
const MEET_M = 30;
/** Close enough to be the same point, given the rounding. */
const TOUCH_M = 1;
/** Meeting places further apart than this are different corners. */
const SAME_CORNER_M = 200;
/** CGE files the riverside highways under a neighbouring district. */
const OUTSIDE_M = 1000;
/** Borders follow streets, whose two sides then fall in different districts. */
const BORDER_M = 40;
/** Pieces further apart than this are different streets with the same name. */
const SAME_STREET_M = 500;
const TYPO_MIN_LETTERS = 8;

/** CGE's names for the subprefectures that GeoSampa calls something else. */
const DISTRICT_ALIASES: Record<string, string> = {
  "ARICANDUVA VILA FORMOSA": "ARICANDUVA FORMOSA CARRAO",
  "CASA VERDE": "CASA VERDE CACHOEIRINHA",
  "FREGUESIA DO O BRASILANDIA": "FREGUESIA BRASILANDIA",
  "FREGUESIA DO O": "FREGUESIA BRASILANDIA",
  SANTANA: "SANTANA TUCURUVI",
  "SAO MIGUEL PAULISTA": "SAO MIGUEL",
};

const NOWHERE: Place = { precision: "none" };

// Metres on a flat map. Across the city its scale is off by under 1%.
const ORIGIN: Point = [-46.6, -23.6];
const M_PER_DEGREE: Point = [102_000, 110_750];
const toMetres = ([lon, lat]: Point): Point => [
  (lon - ORIGIN[0]) * M_PER_DEGREE[0],
  (lat - ORIGIN[1]) * M_PER_DEGREE[1],
];
const round = (degrees: number) => Math.round(degrees * 1e5) / 1e5;
const toDegrees = ([x, y]: Point): Point => [
  round(x / M_PER_DEGREE[0] + ORIGIN[0]),
  round(y / M_PER_DEGREE[1] + ORIGIN[1]),
];

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function boxOf(points: Point[]): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
}

const boxesWithin = (a: Box, b: Box, metres: number) =>
  a[0] <= b[2] + metres &&
  b[0] <= a[2] + metres &&
  a[1] <= b[3] + metres &&
  b[1] <= a[3] + metres;

/** Calls `visit` with both ends of each stretch of a line. */
function eachSegment(points: Point[], visit: (a: Point, b: Point) => void) {
  for (let i = 1; i < points.length; i++) {
    visit(points[i - 1] as Point, points[i] as Point);
  }
}

/** The point of a stretch nearest to `p`. */
function nearestOn(p: Point, a: Point, b: Point): Point {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const along =
    ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.max(0, Math.min(1, along));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** How far along a-b the line c-d crosses it, from 0 to 1. */
function crossing(a: Point, b: Point, c: Point, d: Point): number | null {
  const [abX, abY] = [b[0] - a[0], b[1] - a[1]];
  const [cdX, cdY] = [d[0] - c[0], d[1] - c[1]];
  const cross = abX * cdY - abY * cdX;
  if (cross === 0) return null;
  const [acX, acY] = [c[0] - a[0], c[1] - a[1]];
  const t = (acX * cdY - acY * cdX) / cross;
  const u = (acX * abY - acY * abX) / cross;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

type Meeting = { at: Point; gap: number };

/**
 * Points of a-b close to c-d: where they cross, and beside each end. Two long
 * parallel lines give a point at both ends, so they don't pass for a corner.
 */
function approaches(a: Point, b: Point, c: Point, d: Point): Meeting[] {
  const points = [a, b, nearestOn(c, a, b), nearestOn(d, a, b)];
  const found = points.map((at) => ({
    at,
    gap: distance(at, nearestOn(at, c, d)),
  }));
  const t = crossing(a, b, c, d);
  if (t !== null) found.push({ at: between(a, b, t), gap: 0 });
  return found;
}

function isInside(p: Point, { rings, box }: District): boolean {
  if (p[0] < box[0] || p[0] > box[2] || p[1] < box[1] || p[1] > box[3]) {
    return false;
  }
  let inside = false;
  for (const ring of rings) {
    eachSegment(ring, (a, b) => {
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      ) {
        inside = !inside;
      }
    });
  }
  return inside;
}

/** Metres from a point to a district, 0 when inside. */
function metresOutside(p: Point, district: District): number {
  if (isInside(p, district)) return 0;
  let metres = Infinity;
  for (const ring of district.rings) {
    eachSegment(ring, (a, b) => {
      metres = Math.min(metres, distance(p, nearestOn(p, a, b)));
    });
  }
  return metres;
}

/** The parts of a line inside a district or along its border. */
function clip(points: Point[], district: District): Point[][] {
  if (!boxesWithin(boxOf(points), district.box, BORDER_M)) return [];
  const parts: Point[][] = [];
  let part: Point[] | null = null;
  eachSegment(points, (a, b) => {
    const cuts = [0, 1];
    for (const ring of district.rings) {
      eachSegment(ring, (c, d) => {
        const t = crossing(a, b, c, d);
        if (t !== null) cuts.push(t);
      });
    }
    cuts.sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) {
      const [from, to] = [cuts[i - 1] as number, cuts[i] as number];
      if (from === to) continue;
      const middle = between(a, b, (from + to) / 2);
      if (metresOutside(middle, district) > BORDER_M) {
        part = null;
        continue;
      }
      if (!part) parts.push((part = [between(a, b, from)]));
      part.push(between(a, b, to));
    }
  });
  return parts;
}

/** A street's pieces in metres, unpacked the first time they're needed. */
function piecesOf(street: Street): Piece[] {
  street.pieces ??= street.raw.map((raw) => {
    const points: Point[] = [];
    let [lon, lat] = [0, 0];
    for (let i = 0; i < raw.length; i += 2) {
      lon += raw[i] as number;
      lat += raw[i + 1] as number;
      points.push(toMetres([lon / 1e5, lat / 1e5]));
    }
    return { points, box: boxOf(points) };
  });
  return street.pieces;
}

const BRIDGES = new Set(["PONTE", "VIADUTO"]);
const ROADS = new Set(["RUA", "AVENIDA", "ESTRADA"]);
const isBridge = (type: string) => BRIDGES.has(type) || type === "PASSARELA";

const lettersIn = (key: string) => key.replace(/[^A-Z]/g, "").length;

const districtKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z]+/g, " ")
    .trim();

/** Prepares the streets and districts for `placeFlood`. */
export function indexStreets(
  streets: StreetData[],
  districts: DistrictData,
): StreetIndex {
  const byKey: StreetIndex["byKey"] = new Map();
  for (const [names, raw] of streets) {
    const street: Street = { raw };
    const mainType = normalizeStreet(names[0] ?? "").type;
    const seen = new Set<string>();
    const add = (type: string, key: string) => {
      if (!key || seen.has(`${type} ${key}`)) return;
      seen.add(`${type} ${key}`);
      const same = byKey.get(key);
      if (same) same.push({ type, street });
      else byKey.set(key, [{ type, street }]);
    };
    for (const name of names) {
      const { type: ownType, key } = normalizeStreet(name);
      // "Doutor Miguel Arraes" as another name of a bridge.
      const type = ownType || mainType;
      add(type, key);
      // "Ponte do Jaguaré - Hirant Sanazar" goes by either name.
      if (isBridge(type) && name.includes("-")) {
        for (const half of name.split("-"))
          add(type, normalizeStreet(half).key);
      }
    }
  }
  const byLength: StreetIndex["byLength"] = new Map();
  for (const key of byKey.keys()) {
    if (lettersIn(key) < TYPO_MIN_LETTERS - 1) continue;
    const same = byLength.get(key.length);
    if (same) same.push(key);
    else byLength.set(key.length, [key]);
  }
  return {
    byKey,
    byLength,
    districts: new Map(
      Object.entries(districts).map(([name, degrees]) => {
        const rings = degrees.map((ring) => (ring as Point[]).map(toMetres));
        return [districtKey(name), { rings, box: boxOf(rings.flat()) }];
      }),
    ),
  };
}

/** The streets with this key, or with the only key one letter off. */
function lookUp(key: string, { byKey, byLength }: StreetIndex): Named[] {
  const exact = byKey.get(key);
  if (exact || lettersIn(key) < TYPO_MIN_LETTERS) return exact ?? [];
  const close = [-1, 0, 1].flatMap((extra) =>
    (byLength.get(key.length + extra) ?? []).filter((other) =>
      isOneLetterOff(key, other),
    ),
  );
  return close.length === 1 ? (byKey.get(close[0] as string) ?? []) : [];
}

/** The pieces of every street with this name, anywhere in the city. */
function findStreet(name: string, index: StreetIndex): Piece[] {
  const { type, key } = normalizeStreet(name);
  if (isBridge(type)) return findBridge(name, index);
  const named = lookUp(key, index);
  let found = named.filter(
    (other) => !type || !other.type || other.type === type,
  );
  // CGE and OpenStreetMap disagree on whether some are a "rua" or an "avenida".
  // Only one difference is forgiven, so not in a misspelt name.
  if (
    !found.length &&
    ROADS.has(type) &&
    index.byKey.has(key) &&
    lettersIn(key) >= TYPO_MIN_LETTERS
  ) {
    found = named.filter((other) => ROADS.has(other.type));
  }
  return found.flatMap(({ street }) => piecesOf(street));
}

/**
 * CGE gives a bridge both of its names, as in "PTE DO LIMAO-ADHEMAR F. DA
 * SILVA" or, with no dash, "PTE FREGUESIA DO O P N RODRIGUES". A street with
 * one of these names is somewhere else, so only bridges count.
 */
function findBridge(name: string, index: StreetIndex): Piece[] {
  const { type, key } = normalizeStreet(name);
  const words = key.split(" ");
  const starts = words
    .map((_, i) => words.slice(0, words.length - i).join(" "))
    .filter((start) => lettersIn(start) >= TYPO_MIN_LETTERS);
  const halves = name.split("-").map((half) => normalizeStreet(half).key);
  for (const wanted of [key, ...halves]) {
    const found = bridgesIn(lookUp(wanted, index), type);
    if (found.length) return found;
  }
  for (const start of starts) {
    const found = bridgesIn(index.byKey.get(start) ?? [], type);
    if (found.length) return found;
  }
  return [];
}

/** Bridges and viaducts are the same thing to whoever names them. */
const bridgesIn = (named: Named[], type: string): Piece[] =>
  named
    .filter((found) =>
      BRIDGES.has(type) ? BRIDGES.has(found.type) : found.type === type,
    )
    .flatMap(({ street }) => piecesOf(street));

/**
 * The Pinheiros runs a little west of north. The Tietê has two bends where its
 * eastward traffic goes almost due north.
 */
const TOWARDS: Record<Heading, Point> = {
  north: [-0.3, 1],
  south: [0.3, -1],
  east: [1, 0.3],
  west: [-1, -0.3],
};

/**
 * Whether a piece's traffic goes this way. OpenStreetMap draws one-way roads
 * in the direction of travel, and each bank of a river has one direction.
 */
function goes(heading: Heading, { points }: Piece): boolean {
  const [first, last] = [points[0] as Point, points.at(-1) as Point];
  const [x, y] = TOWARDS[heading];
  return (last[0] - first[0]) * x + (last[1] - first[1]) * y > 0;
}

/** Whether a reference is a street and not a house number. */
const isStreet = (reference: string) =>
  !/^\s*(\d+\s*[A-Z]?\s*$|ALTURA\b)/i.test(reference);

/** Splits what comes within some metres of each other from what doesn't. */
function group<T>(items: T[], linked: (a: T, b: T) => boolean): T[][] {
  const left = new Set(items);
  const groups: T[][] = [];
  for (const first of left) {
    left.delete(first);
    const found = [first];
    // The list grows while it is read, until nothing else is linked.
    for (const item of found) {
      for (const other of left) {
        if (!linked(item, other)) continue;
        left.delete(other);
        found.push(other);
      }
    }
    groups.push(found);
  }
  return groups;
}

/** How far apart the furthest of these are, at most. */
function spreadOf(meetings: Meeting[]): number {
  const box = boxOf(meetings.map(({ at }) => at));
  return distance([box[0], box[1]], [box[2], box[3]]);
}

/** Everywhere two streets come within reach of each other, near a district. */
function findMeetings(
  flooded: Piece[],
  reference: Piece[],
  district: District,
): Meeting[] {
  // The closest one in each square of 10 m: long parallel streets have many.
  const meetings = new Map<string, Meeting>();
  for (const piece of flooded) {
    if (!boxesWithin(piece.box, district.box, OUTSIDE_M)) continue;
    for (const other of reference) {
      if (!boxesWithin(piece.box, other.box, MEET_M)) continue;
      eachSegment(piece.points, (a, b) =>
        eachSegment(other.points, (c, d) => {
          for (const meeting of approaches(a, b, c, d)) {
            if (meeting.gap > MEET_M) continue;
            const square = meeting.at.map((v) => Math.floor(v / 10)).join();
            if (meeting.gap < (meetings.get(square)?.gap ?? Infinity)) {
              meetings.set(square, meeting);
            }
          }
        }),
      );
    }
  }
  return [...meetings.values()].filter(
    ({ at }) => metresOutside(at, district) <= OUTSIDE_M,
  );
}

/** The corner where two streets meet, or null if there is none, or several. */
function findCorner(
  flooded: Piece[],
  reference: Piece[],
  district: District,
): Point | null {
  const meetings = findMeetings(flooded, reference, district);
  if (!meetings.length || spreadOf(meetings) > SAME_CORNER_M) return null;
  // The most central of the closest, so that the mark is on the street itself.
  const smallest = Math.min(...meetings.map(({ gap }) => gap));
  const closest = meetings.filter(({ gap }) => gap <= smallest + TOUCH_M);
  const mean = (axis: 0 | 1) =>
    closest.reduce((sum, { at }) => sum + at[axis], 0) / closest.length;
  const middle: Point = [mean(0), mean(1)];
  return closest.reduce((best, meeting) =>
    distance(meeting.at, middle) < distance(best.at, middle) ? meeting : best,
  ).at;
}

/** Whether two pieces come within some metres of each other. */
function areWithin(a: Piece, b: Piece, metres: number): boolean {
  if (!boxesWithin(a.box, b.box, metres)) return false;
  let close = false;
  eachSegment(a.points, (p, q) =>
    eachSegment(b.points, (r, s) => {
      close ||= approaches(p, q, r, s).some(({ gap }) => gap <= metres);
    }),
  );
  return close;
}

const findDistrict = (name: string, { districts }: StreetIndex) => {
  const key = districtKey(name);
  return districts.get(DISTRICT_ALIASES[key] ?? key);
};

/** Without its district, a flood is never placed. */
export const knowsDistrict = (name: string, streets: StreetIndex) =>
  findDistrict(name, streets) !== undefined;

/**
 * Finds a flood from the street, reference and district CGE wrote. When more
 * than one place fits, it says less rather than guess: a flood on the wrong
 * street misleads people in a storm.
 */
export function placeFlood(
  flood: {
    street: string;
    reference: string | null;
    district: string;
    direction?: string | null;
  },
  streets: StreetIndex,
): Place {
  const district = findDistrict(flood.district, streets);
  if (!district) return NOWHERE;
  const heading = headingOf(flood.street, flood.direction);
  const flooded = findStreet(flood.street, streets).filter(
    (piece) => !heading || goes(heading, piece),
  );
  if (!flooded.length) return NOWHERE;

  // Without a heading, a point could be on the wrong bank of the river.
  const hasOneBank = heading !== null || !isRiverside(flood.street);
  if (hasOneBank && flood.reference && isStreet(flood.reference)) {
    const reference = findStreet(flood.reference, streets);
    const corner = findCorner(flooded, reference, district);
    if (corner) return { precision: "intersection", at: toDegrees(corner) };
  }

  const inDistrict = group(flooded, (a, b) => areWithin(a, b, SAME_STREET_M))
    .map((street) => street.flatMap(({ points }) => clip(points, district)))
    .filter((lines) => lines.length > 0);
  // Two streets of the same name, and nothing to tell which one it is.
  if (inDistrict.length !== 1) return NOWHERE;
  return {
    precision: "street",
    lines: (inDistrict[0] as Point[][]).map((line) => line.map(toDegrees)),
  };
}

/** Keeps what was loaded for the next calls. After a failure it tries again. */
export function onceLoaded<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () => {
    loading ??= load().catch((err: unknown) => {
      loading = undefined;
      throw err;
    });
    return loading;
  };
}

/** The city's streets. The 7 MB file is read once, when first needed. */
export const loadStreets: () => Promise<StreetIndex> = onceLoaded(async () => {
  const [streets, districts] = await Promise.all([
    import("./streets.generated.js"),
    import("./subprefectures.json"),
  ]);
  return indexStreets(JSON.parse(streets.default), districts.default);
});
