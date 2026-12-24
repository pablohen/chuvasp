import { describe, expect, it } from "bun:test";
import { distanceText, regionTitle } from "./text";

describe("regionTitle", () => {
  it("starts with a capital, without the article", () => {
    expect(regionTitle("campinas")).toBe("Região de Campinas");
    expect(regionTitle("grande-sao-paulo")).toBe("Grande São Paulo");
  });
});

describe("distanceText", () => {
  it("rounds, but never to nothing", () => {
    expect(distanceText(12.6)).toBe("a 13 km");
    expect(distanceText(0.2)).toBe("a 1 km");
  });
});
