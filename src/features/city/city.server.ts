import type { Db } from "mongodb";
import type { City } from "~/features/area/cities";
import { buildNow } from "~/features/rain/now.server";
import type { CityResponse } from "./schemas";
import { cityView } from "./view";

export async function loadCity(
  db: Db,
  city: City,
  now: Date,
): Promise<CityResponse> {
  return cityView(await buildNow(db, now, "state"), city);
}
