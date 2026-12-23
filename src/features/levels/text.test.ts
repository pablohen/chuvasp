import { describe, expect, it } from "bun:test";
import { ICON_POINTS, levelIconOf } from "./icons";
import { levelsProblem, trendText } from "./text";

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

describe("levelIconOf", () => {
  it("never draws a missing trend as a steady level", () => {
    expect(levelIconOf(null)).toBe("none");
    expect(ICON_POINTS.none).not.toEqual(ICON_POINTS.steady);
  });
});

describe("levelsProblem", () => {
  const NOW = Date.parse("2026-12-23T21:00:00Z");
  const status = (lastSuccessAt: string | null, failing = false) =>
    levelsProblem({ lastSuccessAt, failing }, NOW);

  it("is silent while the source works", () => {
    expect(status("2026-12-23T20:50:00.000Z")).toBeNull();
  });

  it("tells failing, old and never read apart from working", () => {
    expect(status("2026-12-23T20:50:00.000Z", true)).toBe(
      "Níveis desatualizados: última consulta há 10 min.",
    );
    expect(status("2026-12-23T19:00:00.000Z")).toBe(
      "Níveis desatualizados: última consulta há 2 h.",
    );
    expect(status(null)).toBe("Não foi possível consultar os níveis agora.");
  });
});
