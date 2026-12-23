/**
 * The city's estimated 100-year flood areas, painted into four images by
 * scripts/build-flood-areas.ts. The grid is shared with that script, so the
 * corners here cannot drift from the pixels.
 */

/** Earth radius of Web Mercator, in metres. */
const R = 6378137;
const RAD = Math.PI / 180;
const project = (lng: number, lat: number): [number, number] => [
  R * lng * RAD,
  R * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)),
];
const unproject = (x: number, y: number): [number, number] => [
  x / R / RAD,
  (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD,
];

/** Side of a pixel in Mercator metres: about 10 m on the ground in São Paulo. */
const PIXEL = 10.9;
export const TILE_WIDTH = 2400;
export const TILE_HEIGHT = 3680;
/** The overviews have this many times fewer pixels each way. */
export const OVERVIEW_SCALE = 4;
/** The images' only colour: red, green, blue. */
export const AREA_COLOR = [0x6b, 0x7f, 0x99] as const;
/** Light enough to read the streets below it. */
export const AREA_OPACITY = { light: 0.5, dark: 0.45 } as const;
// Just north-west of the city; two tiles each way reach past its other side.
const [WEST, NORTH] = project(-46.83, -23.35);

/** Where a point falls, in pixels from the top left of the four images. */
export function toPixel(lng: number, lat: number): [number, number] {
  const [x, y] = project(lng, lat);
  return [(x - WEST) / PIXEL, (NORTH - y) / PIXEL];
}

type Corner = [number, number];
const corner = (column: number, row: number) =>
  unproject(
    WEST + column * TILE_WIDTH * PIXEL,
    NORTH - row * TILE_HEIGHT * PIXEL,
  );
const tile = (name: string, column: number, row: number) => ({
  name,
  url: `/flood-areas/${name}.png`,
  /** For the whole city at once: MapLibre can't shrink an image smoothly. */
  overviewUrl: `/flood-areas/${name}-overview.png`,
  /** Top left, top right, bottom right, bottom left. */
  coordinates: [
    corner(column, row),
    corner(column + 1, row),
    corner(column + 1, row + 1),
    corner(column, row + 1),
  ] as [Corner, Corner, Corner, Corner],
});

export const FLOOD_AREAS = [
  tile("nw", 0, 0),
  tile("ne", 1, 0),
  tile("sw", 0, 1),
  tile("se", 1, 1),
];
/** The ones worth loading: the south-east has no estimate at all. */
export const PAINTED_AREAS = FLOOD_AREAS.filter(({ name }) => name !== "se");

/**
 * Whether the source covers the whole city. It does not: it has 41 river basins,
 * and nothing at all south of latitude -23.84, about 19 km short of the city's end.
 */
export const WHOLE_CITY: boolean = false;
