import { describe, expect, it } from "bun:test";
import { CITIES } from "~/features/area/cities";
import type { SourceStatus, Warning } from "~/features/rain/schemas";
import {
  areaText,
  elsewhereText,
  noneText,
  sourceProblems,
  timesText,
  warningsLine,
} from "./text";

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
    const text = (cities: string[]) => areaText(cities, "grande-sao-paulo");
    expect(text(["3550308"])).toBe("São Paulo");
    expect(text(["3550308", "3547809", "3513801"])).toBe(
      "Diadema, Santo André e São Paulo",
    );
    expect(text([...CITIES.keys()].slice(0, 4))).toBe("4 municípios");
  });

  it("names a whole region, or the state", () => {
    const of = (region: string) =>
      [...CITIES.values()]
        .filter((c) => c.region === region)
        .map((c) => c.code);
    expect(areaText(of("grande-sao-paulo"), "grande-sao-paulo")).toBe(
      "Toda a Grande São Paulo",
    );
    expect(areaText(of("campinas"), "campinas")).toBe(
      "Toda a região de Campinas",
    );
    expect(areaText([...CITIES.keys()], "state")).toBe(
      "Todo o estado de São Paulo",
    );
    // As many cities, but not the same ones.
    const other = [...of("campinas").slice(1), "3550308"];
    expect(areaText(other, "campinas")).toBe("87 municípios");
  });

  it("never shows a code it doesn't know", () => {
    expect(areaText(["9999999", "3550308"], "state")).toBe("2 municípios");
  });
});

describe("noneText", () => {
  it("says where there is none", () => {
    const none = "Nenhum aviso de chuva ou deslizamento em vigor para";
    expect(noneText("campinas")).toBe(`${none} a região de Campinas.`);
    expect(noneText("grande-sao-paulo")).toBe(`${none} a Grande São Paulo.`);
    expect(noneText("state")).toBe(`${none} o estado de São Paulo.`);
  });
});

describe("elsewhereText", () => {
  it("counts those in force only", () => {
    const later = { ...inmet, startsAt: "2026-12-24T01:00:00.000Z" };
    expect(elsewhereText([], NOW)).toBeNull();
    expect(elsewhereText([later], NOW)).toBeNull();
    expect(elsewhereText([inmet, later], NOW)).toBe(
      "1 aviso em vigor em outras regiões do estado.",
    );
    expect(elsewhereText([inmet, inmet, inmet], NOW)).toBe(
      "3 avisos em vigor em outras regiões do estado.",
    );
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
    expect(
      sourceProblems({ inmet: ok, cemaden: ok, statewide: true }, NOW, "state"),
    ).toEqual([]);
  });

  it("names a failing source and the age of its data", () => {
    const failing = { ...ok, failing: true };
    expect(
      sourceProblems(
        { inmet: failing, cemaden: ok, statewide: true },
        NOW,
        "state",
      ),
    ).toEqual([
      "Não foi possível consultar o INMET agora. Última consulta: há 15 min.",
    ]);
  });

  it("names a source that was never read", () => {
    const never = { lastSuccessAt: null, failing: false };
    expect(
      sourceProblems(
        { inmet: ok, cemaden: never, statewide: true },
        NOW,
        "state",
      ),
    ).toEqual(["Não foi possível consultar o Cemaden agora."]);
  });

  it("doesn't trust a read that is too old", () => {
    const old = { lastSuccessAt: "2026-12-23T19:00:00.000Z", failing: false };
    expect(
      sourceProblems(
        { inmet: old, cemaden: ok, statewide: true },
        NOW,
        "state",
      ),
    ).toEqual([
      "Não foi possível consultar o INMET agora. Última consulta: há 2 h.",
    ]);
  });
});

describe("sourceProblems outside the metro area", () => {
  it("says when the last read didn't cover the state", () => {
    const ok = { lastSuccessAt: "2026-12-23T20:45:00.000Z", failing: false };
    const old = { inmet: ok, cemaden: ok };
    const unread =
      "Os avisos de fora da Grande São Paulo ainda não foram consultados.";
    expect(sourceProblems(old, NOW, "campinas")).toEqual([unread]);
    expect(sourceProblems(old, NOW, "state")).toEqual([unread]);
    expect(sourceProblems(old, NOW, "grande-sao-paulo")).toEqual([]);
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
    warningsLine(
      { inmet, cemaden: ok, items, statewide: true },
      nowMs,
      "campinas",
    );

  it("never passes a read of the metro area only for no warnings", () => {
    const old = { inmet: ok, cemaden: ok, items: [] };
    expect(warningsLine(old, nowMs, "campinas")).toBe(
      "Não foi possível consultar todos os avisos oficiais.",
    );
    expect(warningsLine(old, nowMs, "grande-sao-paulo")).toBeNull();
  });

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
