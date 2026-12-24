import type { Warning } from "~/features/rain/schemas";
import { CITIES, cityNamed } from "./cities";
import { DEFAULT_SCOPE, type Scope } from "./regions";

/** Whether a station's city, by name, is in the scope. */
export const inScope = (cityName: string, scope: Scope): boolean =>
  scope === "state" || cityNamed(cityName)?.region === scope;

/**
 * The warnings that touch the scope, with only its cities, and the others as
 * they are. The visitor's cities count too: one may be across a region's border.
 */
export function warningsIn(
  items: Warning[],
  scope: Scope,
  visitorCities: string[] = [],
): { here: Warning[]; elsewhere: Warning[] } {
  if (scope === "state") return { here: items, elsewhere: [] };
  const here: Warning[] = [];
  const elsewhere: Warning[] = [];
  for (const item of items) {
    const cities = item.cities.filter(
      (c) => CITIES.get(c)?.region === scope || visitorCities.includes(c),
    );
    if (cities.length > 0) here.push({ ...item, cities });
    else elsewhere.push(item);
  }
  return { here, elsewhere };
}

/** The warnings for any of these cities; all of them when none is known. */
export const warningsAt = (items: Warning[], cities: string[]): Warning[] =>
  cities.length === 0
    ? items
    : items.filter((w) => w.cities.some((code) => cities.includes(code)));

/**
 * What the panel shows: the visitor's region while "Perto de mim" is open.
 * That region must never go into the URL, which the server receives.
 */
export const panelScope = (
  region: Scope | undefined,
  nearMe: { kind: "ok"; scope: Scope } | { kind: "message" } | null,
): Scope => (nearMe?.kind === "ok" ? nearMe.scope : (region ?? DEFAULT_SCOPE));

/** Floods are known only in the capital: elsewhere, no list may suggest none. */
export const hasFloods = (scope: Scope): boolean =>
  scope === DEFAULT_SCOPE || scope === "state";
