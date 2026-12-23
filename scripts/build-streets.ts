/**
 * Builds the files that place floods, `bun scripts/build-streets.ts`:
 * - src/features/floods/streets.generated.js, São Paulo's named streets from
 *   OpenStreetMap, © OpenStreetMap contributors, under the ODbL.
 * - src/features/floods/subprefectures.json, the borders of the 32
 *   subprefectures, from GeoSampa.
 *
 * Downloads stay in .cache/. Delete them there to get newer data.
 */
import { rename } from "node:fs/promises";
import type { DistrictData, StreetData } from "../src/features/floods/place.ts";

const OVERPASS = "https://overpass-api.de/api/interpreter";
const STREETS_QUERY =
  "[out:json][timeout:300];" +
  'area["IBGE:GEOCODIGO"="3550308"]->.city;' +
  "way(area.city)[highway][name];out tags geom;";
const SUBPREFECTURES =
  "http://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs" +
  "?service=WFS&version=2.0.0&request=GetFeature" +
  "&outputFormat=application/json&srsName=EPSG:4326" +
  "&typeNames=geoportal:subprefeitura";

const FOLDER = `${import.meta.dir}/../src/features/floods`;
const CACHE = `${import.meta.dir}/../.cache`;
const MIN_PIECES = 90_000;
const DISTRICTS = 32;
/** 10 m, in degrees. */
const TOLERANCE = 10 / 111_000;

const NAME_TAGS = [
  "name",
  "alt_name",
  "official_name",
  "bridge:name",
  "tunnel:name",
];
// CGE still says "Ponte Atílio Fontana", which OpenStreetMap keeps only as an
// old name. A street's old name may since have gone to another street.
const OLD_BRIDGE = /^(ponte|viaduto)\s/i;

type Point = [number, number];
type Overpass = {
  remark?: string;
  elements: {
    type: string;
    tags: Record<string, string>;
    geometry: { lat: number; lon: number }[];
  }[];
};
type Borders = {
  features: {
    geometry: { type: string; coordinates: Point[][] | Point[][][] };
    properties: { nm_subprefeitura: string };
  }[];
};

async function download<T>(file: string, url: string, init?: RequestInit) {
  const path = `${CACHE}/${file}`;
  const cached = Bun.file(path);
  if (await cached.exists()) return (await cached.json()) as T;
  const response = await fetch(url, {
    ...init,
    headers: { "User-Agent": "data-download/1.0" },
    signal: AbortSignal.timeout(400_000),
  });
  if (!response.ok) throw new Error(`${file}: status ${response.status}`);
  const text = await response.text();
  const data = JSON.parse(text) as T;
  await Bun.write(`${path}.part`, text);
  await rename(`${path}.part`, path);
  return data;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The street's names, the main one first. */
function namesOf(tags: Record<string, string>): string[] {
  const split = (tag: string) =>
    (tags[tag] ?? "")
      .split(";")
      .map((name) => name.trim())
      .filter(Boolean);
  return [
    ...new Set([
      ...NAME_TAGS.flatMap(split),
      ...split("old_name").filter((name) => OLD_BRIDGE.test(name)),
    ]),
  ];
}

/** Streets with the same names together, one entry for each set of names. */
function toStreets({ elements }: Overpass): StreetData[] {
  const streets = new Map<string, StreetData>();
  for (const { tags, geometry } of elements) {
    const names = namesOf(tags);
    if (!names.length || !(geometry?.length > 1)) continue;
    const key = JSON.stringify(names);
    const street = streets.get(key) ?? [names, []];
    streets.set(key, street);
    let last: Point = [0, 0];
    const piece: number[] = [];
    for (const { lon, lat } of geometry) {
      const at: Point = [Math.round(lon * 1e5), Math.round(lat * 1e5)];
      if (at[0] === last[0] && at[1] === last[1]) continue;
      piece.push(at[0] - last[0], at[1] - last[1]);
      last = at;
    }
    street[1].push(piece);
  }
  return [...streets]
    .sort(([a], [b]) => byText(a, b))
    .map(([, [names, pieces]]) => [
      names,
      pieces.sort((a, b) => byText(a.join(), b.join())),
    ]);
}

/** Drops the points that move a line by less than the tolerance. */
function simplify(points: Point[]): Point[] {
  const first = points[0]!;
  const last = points.at(-1)!;
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(dx, dy);
  let furthest = 0;
  let split = 0;
  points.forEach(([x, y], i) => {
    const [px, py] = [x - first[0], y - first[1]];
    // A closed ring starts and ends at one point.
    const off = length
      ? Math.abs(px * dy - py * dx) / length
      : Math.hypot(px, py);
    if (off > furthest) [furthest, split] = [off, i];
  });
  if (furthest <= TOLERANCE) return [first, last];
  return [
    ...simplify(points.slice(0, split + 1)).slice(0, -1),
    ...simplify(points.slice(split)),
  ];
}

function toDistricts({ features }: Borders): DistrictData {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  return Object.fromEntries(
    features
      .map(({ geometry, properties }) => {
        const rings = (
          geometry.type === "Polygon"
            ? geometry.coordinates
            : geometry.coordinates.flat()
        ) as Point[][];
        return [
          properties.nm_subprefeitura,
          rings.map((ring) => simplify(ring).map((point) => point.map(round))),
        ] as const;
      })
      .sort(([a], [b]) => byText(a, b)),
  );
}

const overpass = await download<Overpass>("overpass-streets.json", OVERPASS, {
  method: "POST",
  body: new URLSearchParams({ data: STREETS_QUERY }),
});
if (overpass.remark) throw new Error(`Overpass: ${overpass.remark}`);
const streets = toStreets(overpass);
const pieces = streets.reduce((sum, [, lines]) => sum + lines.length, 0);
if (pieces < MIN_PIECES) throw new Error(`only ${pieces} pieces of street`);

const districts = toDistricts(
  await download<Borders>("subprefectures.json", SUBPREFECTURES),
);
const found = Object.keys(districts).length;
if (found !== DISTRICTS) throw new Error(`${found} subprefectures`);

// A line for each street, so that a new download gives a readable diff. The
// backslashes keep the line breaks out of the string.
const lines = streets.map((street) =>
  JSON.stringify(JSON.stringify(street)).slice(1, -1),
);
await Bun.write(
  `${FOLDER}/streets.generated.js`,
  "// © OpenStreetMap contributors, ODbL. Built by scripts/build-streets.ts.\n" +
    `export default "[\\\n${lines.join(",\\\n")}\\\n]";\n`,
);
await Bun.write(
  `${FOLDER}/subprefectures.json`,
  `{\n${Object.entries(districts)
    .map(([name, rings]) => `${JSON.stringify(name)}: ${JSON.stringify(rings)}`)
    .join(",\n")}\n}\n`,
);
console.log(`${streets.length} streets, ${pieces} pieces, ${found} districts`);
