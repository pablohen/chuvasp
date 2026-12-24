import { describe, expect, it } from "bun:test";
import type { Warning } from "~/features/rain/schemas";
import { hasFloods, inScope, warningsIn } from "./scope";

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

describe("hasFloods", () => {
  it("is true only where the capital is", () => {
    expect(hasFloods("grande-sao-paulo")).toBe(true);
    expect(hasFloods("state")).toBe(true);
    expect(hasFloods("campinas")).toBe(false);
  });
});
