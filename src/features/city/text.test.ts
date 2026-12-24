import { describe, expect, it } from "bun:test";
import { distanceText, moreText, regionTitle } from "./text";

describe("regionTitle", () => {
  it("starts with a capital, without the article", () => {
    expect(regionTitle("campinas")).toBe("Região de Campinas");
    expect(regionTitle("grande-sao-paulo")).toBe("Grande São Paulo");
  });
});

describe("moreText", () => {
  it("counts the stations behind it", () => {
    expect(moreText(130)).toBe("Mostrar as outras 130 estações");
    expect(moreText(1)).toBe("Mostrar a outra estação");
  });

  it("says how many of them have no data", () => {
    expect(moreText(130, 12)).toBe(
      "Mostrar as outras 130 estações (12 sem dados)",
    );
    expect(moreText(1, 1)).toBe("Mostrar a outra estação (sem dados)");
  });
});

describe("distanceText", () => {
  it("rounds, but never to nothing", () => {
    expect(distanceText(12.6)).toBe("a 13 km");
    expect(distanceText(0.2)).toBe("a 1 km");
  });
});
