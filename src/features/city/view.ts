import { type City, middleOf } from "../area/cities";
import type { NowResponse } from "../rain/schemas";
import { nearest } from "../rain/view";
import type { CityResponse } from "./schemas";

const NEAREST = 3;

export function cityView(now: NowResponse, city: City): CityResponse {
  const { generatedAt, snapshotAt, sources, levels, warnings } = now;
  const isHere = (s: { city: string }) => s.city === city.name;
  const stations = now.stations.filter(isHere);
  return {
    generatedAt,
    snapshotAt,
    sources,
    stations,
    nearest:
      stations.length > 0 ? [] : nearest(now.stations, middleOf(city), NEAREST),
    ...(levels && {
      levels: { ...levels, stations: levels.stations.filter(isHere) },
    }),
    ...(warnings && {
      warnings: {
        ...warnings,
        items: warnings.items
          .filter((w) => w.cities.includes(city.code))
          .map((w) => ({ ...w, cities: [city.code] })),
      },
    }),
  };
}
