import { describe, expect, it } from "bun:test";
import { METRO_CITIES } from "~/features/rain/metro";
import type { SourceStatus, Warning } from "~/features/rain/schemas";
import { areaText, sourceProblems, timesText, warningsLine } from "./text";

const NOW = Date.parse("2026-12-23T21:00:00Z");
const inmet: Warning = {
  id: "inmet:1",
  source: "inmet",
  event: "Tempestade",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities: ["3550308"],
  startsAt: "2026-12-23T12:00:00.000Z",
  endsAt: "2026-12-24T02:59:00.000Z",
  firstSeenAt: "2026-12-23T13:00:00.000Z",
  risks: [],
};
const cemaden: Warning = { ...inmet, source: "cemaden", endsAt: null };

describe("areaText", () => {
  it("names up to three cities, then counts them", () => {
    expect(areaText([...METRO_CITIES.keys()])).toBe("Toda a Grande São Paulo");
    expect(areaText(["3550308"])).toBe("São Paulo");
    expect(areaText(["3550308", "3547809", "3513801"])).toBe(
      "Diadema, Santo André e São Paulo",
    );
    expect(areaText([...METRO_CITIES.keys()].slice(0, 4))).toBe("4 municípios");
  });
});

describe("timesText", () => {
  it("shows INMET's period in Brasília time", () => {
    expect(timesText(inmet, NOW)).toBe("Até 23 de dez., 23:59");
    const startsAt = "2026-12-23T22:00:00.000Z";
    expect(timesText({ ...inmet, startsAt }, NOW)).toBe(
      "De 23 de dez., 19:00 até 23 de dez., 23:59",
    );
  });

  it("shows when Cemaden issued an alert, or when it was first seen", () => {
    expect(timesText(cemaden, NOW)).toBe("Emitido em 23 de dez., 09:00");
    expect(timesText({ ...cemaden, startsAt: null }, NOW)).toBe(
      "Visto pela primeira vez em 23 de dez., 10:00",
    );
  });
});

describe("sourceProblems", () => {
  const ok = { lastSuccessAt: "2026-12-23T20:45:00.000Z", failing: false };

  it("says nothing when both work", () => {
    expect(sourceProblems({ inmet: ok, cemaden: ok }, NOW)).toEqual([]);
  });

  it("names a failing source and the age of its data", () => {
    const failing = { ...ok, failing: true };
    expect(sourceProblems({ inmet: failing, cemaden: ok }, NOW)).toEqual([
      "Não foi possível consultar o INMET agora. Última consulta: há 15 min.",
    ]);
  });

  it("names a source that was never read", () => {
    const never = { lastSuccessAt: null, failing: false };
    expect(sourceProblems({ inmet: ok, cemaden: never }, NOW)).toEqual([
      "Não foi possível consultar o Cemaden agora.",
    ]);
  });

  it("doesn't trust a read that is too old", () => {
    const old = { lastSuccessAt: "2026-12-23T19:00:00.000Z", failing: false };
    expect(sourceProblems({ inmet: old, cemaden: ok }, NOW)).toEqual([
      "Não foi possível consultar o INMET agora. Última consulta: há 2 h.",
    ]);
  });
});

describe("warningsLine", () => {
  const at = "2026-12-22T21:00:00.000Z";
  const nowMs = Date.parse(at);
  const ok = { lastSuccessAt: at, failing: false };
  const warning = (id: string, rest: Partial<Warning> = {}): Warning => ({
    id,
    source: "inmet",
    event: "Tempestade",
    severity: 2,
    severityLabel: "Perigo",
    cities: ["3550308"],
    startsAt: null,
    endsAt: null,
    firstSeenAt: at,
    risks: [],
    ...rest,
  });
  const line = (items: Warning[], inmet: SourceStatus = ok) =>
    warningsLine({ inmet, cemaden: ok, items }, nowMs);

  it("counts the warnings in force only", () => {
    const later = "2026-12-23T03:00:00.000Z";
    expect(line([warning("a")])).toBe("1 aviso oficial em vigor.");
    expect(line([warning("a"), warning("b")])).toBe(
      "2 avisos oficiais em vigor.",
    );
    expect(line([warning("a", { startsAt: later })])).toBeNull();
    expect(line([warning("a", { endsAt: at })])).toBeNull();
  });

  it("never passes an unread source for no warnings", () => {
    for (const inmet of [
      { ...ok, failing: true },
      { lastSuccessAt: null, failing: false },
    ]) {
      expect(line([], inmet)).toBe(
        "Não foi possível consultar todos os avisos oficiais.",
      );
      expect(line([warning("a")], inmet)).toBe(
        "1 aviso oficial em vigor. Pode haver outros: não foi possível consultar todos.",
      );
    }
  });
});
