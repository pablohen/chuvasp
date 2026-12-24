import { describe, expect, it } from "bun:test";
import { CITIES, scopeBounds } from "./cities";
import { DEFAULT_SCOPE, REGIONS, SCOPES, scopeName } from "./regions";

describe("REGIONS", () => {
  it("goes from A to Z, with the whole state last", () => {
    const names = REGIONS.map((r) => r.name);
    expect(names).toEqual(
      names.toSorted((a, b) => a.localeCompare(b, "pt-BR")),
    );
    expect(SCOPES.at(-1)).toBe("state");
  });

  it("names the regions and the whole state", () => {
    expect(REGIONS).toHaveLength(12);
    expect(scopeName(DEFAULT_SCOPE)).toBe("Grande São Paulo");
    expect(scopeName("campinas")).toBe("Campinas");
    expect(scopeName("state")).toBe("Todo o estado");
  });

  it("holds each city inside its region, and each region in the state", () => {
    const holds = (
      [w, s, e, n]: readonly number[],
      [w1, s1, e1, n1]: readonly number[],
    ) => w! <= w1! && s! <= s1! && e! >= e1! && n! >= n1!;
    for (const city of CITIES.values()) {
      expect(holds(scopeBounds(city.region), city.bounds)).toBe(true);
      expect(holds(scopeBounds("state"), city.bounds)).toBe(true);
    }
    expect(scopeBounds("state")[0]).toBeCloseTo(-53.12, 1);
  });
});
