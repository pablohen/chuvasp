import type { Db } from "mongodb";
import type { City } from "~/features/area/cities";
import { loadMonths } from "~/features/month/load.server";
import { buildNow } from "~/features/rain/now.server";
import type { CityResponse } from "./schemas";
import { cityView } from "./view";

export async function loadCity(
  db: Db,
  city: City,
  now: Date,
): Promise<CityResponse> {
  const view = cityView(await buildNow(db, now, "state"), city);
  const shown = [...view.stations, ...view.nearest.map((n) => n.station)];
  try {
    const months = await loadMonths(db, shown, now);
    return { ...view, ...(months && { months }) };
  } catch (err) {
    // The page is about now: it does without the month.
    console.error("city: months failed:", err);
    return view;
  }
}
