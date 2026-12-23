import { describe, expect, it } from "bun:test";
import { trendText } from "./text";

describe("trendText", () => {
  it("names the trend, with the change when its unit is known", () => {
    expect(trendText({ trend: "rising", changeCm: 68 })).toBe(
      "Subindo (+68 cm em relação às 2 horas anteriores)",
    );
    expect(trendText({ trend: "falling", changeCm: -1204 })).toBe(
      "Baixando (−1.204 cm em relação às 2 horas anteriores)",
    );
    expect(trendText({ trend: "rising", changeCm: null })).toBe("Subindo");
  });

  it("doesn't give a number to a steady level", () => {
    expect(trendText({ trend: "steady", changeCm: 3 })).toBe("Estável");
  });

  it("says when there's no trend", () => {
    expect(trendText({ trend: null, changeCm: null })).toBe("Sem tendência");
  });
});
