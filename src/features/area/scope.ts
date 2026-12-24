import type { Warning } from "~/features/rain/schemas";
import { CITIES, cityNamed } from "./cities";
import { DEFAULT_SCOPE, type Scope } from "./regions";

/** Whether a station's city, by name, is in the scope. */
export const inScope = (cityName: string, scope: Scope): boolean =>
  scope === "state" || cityNamed(cityName)?.region === scope;

/**
 * The warnings that touch the scope, with only its cities, and the others as
 * they are.
 */
export function warningsIn(
  items: Warning[],
  scope: Scope,
): { here: Warning[]; elsewhere: Warning[] } {
  if (scope === "state") return { here: items, elsewhere: [] };
  const here: Warning[] = [];
  const elsewhere: Warning[] = [];
  for (const item of items) {
    const cities = item.cities.filter((c) => CITIES.get(c)?.region === scope);
    if (cities.length > 0) here.push({ ...item, cities });
    else elsewhere.push(item);
  }
  return { here, elsewhere };
}

/** Floods are known only in the capital: elsewhere, no list may suggest none. */
export const hasFloods = (scope: Scope): boolean =>
  scope === DEFAULT_SCOPE || scope === "state";
