import { describe, expect, it } from "bun:test";
import { CITIES, scopeBounds } from "./cities";
import { DEFAULT_SCOPE, REGIONS, scopeName } from "./regions";

describe("REGIONS", () => {
  it("starts with the metro area, and names the whole state", () => {
    expect(REGIONS).toHaveLength(12);
    expect(REGIONS[0]?.slug).toBe(DEFAULT_SCOPE);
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
