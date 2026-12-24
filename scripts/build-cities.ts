/**
 * Builds src/features/area/cities.json and city-shapes.json from IBGE's list
 * and mesh of São Paulo state: `bun scripts/build-cities.ts`. The responses
 * stay in .cache/cities/; delete them to get new data.
 */
import { REGIONS } from "../src/features/area/regions.ts";

const API = "https://servicodados.ibge.gov.br/api";
const CACHE = ".cache/cities";
const CITIES = 645;
/** São Paulo's own mesh is the only one split by its immediate regions. */
const SPLIT = "São Paulo";

type Point = [number, number];
type Listed = {
  id: number;
  nome: string;
  "regiao-imediata": {
    nome: string;
    "regiao-intermediaria": { nome: string };
  };
};
type Mesh = {
  features: {
    properties: { codarea: string };
    geometry:
      | { type: "Polygon"; coordinates: Point[][] }
      | { type: "MultiPolygon"; coordinates: Point[][][] };
  }[];
};

async function load<T>(name: string, path: string): Promise<T> {
  const file = Bun.file(`${CACHE}/${name}.json`);
  if (!(await file.exists())) {
    const response = await fetch(`${API}${path}`, {
      headers: { "User-Agent": "data-download/1.0" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`${name}: status ${response.status}`);
    const text = await response.text();
    JSON.parse(text);
    await Bun.write(file, text);
  }
  return (await file.json()) as T;
}

const round = (value: number) => Math.round(value * 1000) / 1000;
/** To 2 decimals, away from the city, so that its box still holds it all. */
const down = (value: number) => Math.floor(value * 100) / 100;
const up = (value: number) => Math.ceil(value * 100) / 100;

const list = await load<Listed[]>(
  "list",
  "/v1/localidades/estados/35/municipios",
);
const mesh = await load<Mesh>(
  "mesh",
  "/v3/malhas/estados/35?intrarregiao=municipio&qualidade=minima&formato=application/vnd.geo+json",
);
if (list.length !== CITIES || new Set(list.map((c) => c.nome)).size !== CITIES)
  throw new Error(`${list.length} cities, or a repeated name`);

const shapes: Record<string, Point[][]> = {};
for (const { properties, geometry } of mesh.features) {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  shapes[properties.codarea] = polygons.map((rings) => {
    const outer = rings[0]?.map(([x, y]): Point => [round(x), round(y)]);
    if (!outer || outer.length < 4)
      throw new Error(`${properties.codarea}: empty shape`);
    return outer.filter(
      ([x, y], i) =>
        i === 0 || x !== outer[i - 1]![0] || y !== outer[i - 1]![1],
    );
  });
}

const cities = list
  .map((city) => {
    const code = String(city.id);
    const immediate = city["regiao-imediata"];
    const wider = immediate["regiao-intermediaria"].nome;
    const area = wider === SPLIT ? immediate.nome : wider;
    const region = REGIONS.find((r) => r.ibge === area);
    const points = shapes[code]?.flat();
    if (!region || !points) throw new Error(`${city.nome}: no region or shape`);
    const lons = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    return [
      code,
      city.nome,
      region.slug,
      down(Math.min(...lons)),
      down(Math.min(...lats)),
      up(Math.max(...lons)),
      up(Math.max(...lats)),
    ];
  })
  .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

const lines = (rows: string[]) => rows.join(",\n");
await Bun.write(
  "src/features/area/cities.json",
  `[\n${lines(cities.map((row) => JSON.stringify(row)))}\n]\n`,
);
await Bun.write(
  "src/features/area/city-shapes.json",
  `{\n${lines(
    Object.entries(shapes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, rings]) => `"${code}":${JSON.stringify(rings)}`),
  )}\n}\n`,
);
console.log(`${cities.length} cities in ${REGIONS.length} regions`);
