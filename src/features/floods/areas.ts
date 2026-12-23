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
  url: `/flood-areas/${name}.png`,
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

/**
 * Whether the source covers the whole city. It does not: it has 41 river basins,
 * and nothing at all south of latitude -23.84, about 19 km short of the city's end.
 */
export const WHOLE_CITY: boolean = false;
