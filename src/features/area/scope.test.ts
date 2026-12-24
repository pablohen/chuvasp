import { describe, expect, it } from "bun:test";
import type { Warning } from "~/features/rain/schemas";
import {
  hasFloods,
  inScope,
  panelScope,
  warningsAt,
  warningsIn,
} from "./scope";

const warning = (id: string, cities: string[]): Warning => ({
  id,
  source: "inmet",
  event: "Tempestade",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities,
  startsAt: null,
  endsAt: null,
  firstSeenAt: "2026-12-23T12:00:00.000Z",
  risks: [],
});
const CAMPINAS = "3509502";
const PIRACICABA = "3538709";
const BAURU = "3506003";

describe("inScope", () => {
  it("places a station by its city's name", () => {
    expect(inScope("Piracicaba", "campinas")).toBe(true);
    expect(inScope("Piracicaba", "grande-sao-paulo")).toBe(false);
    expect(inScope("Piracicaba", "state")).toBe(true);
    expect(inScope("Curitiba", "campinas")).toBe(false);
  });
});

describe("warningsIn", () => {
  const both = warning("both", [BAURU, CAMPINAS, PIRACICABA]);
  const bauru = warning("bauru", [BAURU]);

  it("cuts a warning's cities to the region, and keeps the others apart", () => {
    const { here, elsewhere } = warningsIn([both, bauru], "campinas");
    expect(here).toEqual([{ ...both, cities: [CAMPINAS, PIRACICABA] }]);
    expect(elsewhere).toEqual([bauru]);
  });

  it("leaves nothing out of the whole state", () => {
    expect(warningsIn([both, bauru], "state")).toEqual({
      here: [both, bauru],
      elsewhere: [],
    });
  });
});

describe("warningsAt", () => {
  it("keeps those for the visitor's cities, or all when unknown", () => {
    const items = [warning("a", [BAURU]), warning("b", [CAMPINAS])];
    const ids = (cities: string[]) =>
      warningsAt(items, cities).map((w) => w.id);
    expect(ids([CAMPINAS, PIRACICABA])).toEqual(["b"]);
    expect(ids([PIRACICABA])).toEqual([]);
    expect(ids([])).toEqual(["a", "b"]);
  });
});

describe("panelScope", () => {
  it("follows the visitor while near me is open, then the link again", () => {
    expect(panelScope(undefined, null)).toBe("grande-sao-paulo");
    expect(panelScope("santos", null)).toBe("santos");
    expect(panelScope("santos", { kind: "ok", scope: "bauru" })).toBe("bauru");
    expect(panelScope("santos", { kind: "message" })).toBe("santos");
  });
});

describe("hasFloods", () => {
  it("is true only where the capital is", () => {
    expect(hasFloods("grande-sao-paulo")).toBe(true);
    expect(hasFloods("state")).toBe(true);
    expect(hasFloods("campinas")).toBe(false);
  });
});
