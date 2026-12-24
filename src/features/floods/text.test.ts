import { describe, expect, it } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import {
  floodRainText,
  floodStatus,
  floodsProblem,
  floodsProblemSpoken,
  noEndText,
  noFloodsText,
  startText,
  unplacedText,
  whereText,
} from "./text";

const NOW = Date.parse("2026-12-16T21:00:00Z"); // 18:00 in Brasília
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const flood: Flood = {
  id: "2026-12-16|R SAMARITA|AMBOS|AV NSRA DO O|17:00",
  day: "2026-12-16",
  zone: "Zona Norte",
  district: "Casa Verde",
  street: "R SAMARITA",
  direction: "AMBOS",
  reference: "AV NSRA DO O",
  startsAt: ago(60),
  endsAt: null,
  open: true,
  passable: false,
  place: { precision: "none" },
};
const ended = { open: false, endsAt: "2026-12-16T20:16:00.000Z" };

describe("floodStatus", () => {
  it("says whether an active flood can be passed", () => {
    expect(floodStatus(flood, NOW)).toBe("Ativo · intransitável");
    expect(floodStatus({ ...flood, passable: true }, NOW)).toBe(
      "Ativo · transitável",
    );
  });

  it("gives the end in Brasília time, with the day when it isn't today", () => {
    expect(floodStatus({ ...flood, ...ended }, NOW)).toBe("Encerrado às 17:16");
    expect(floodStatus({ ...flood, ...ended }, NOW + 24 * 3600_000)).toBe(
      "Encerrado em 16 de dez., 17:16",
    );
  });

  it("doesn't call a flood ended before its end", () => {
    const endsAt = new Date(NOW + 60_000).toISOString();
    expect(floodStatus({ ...flood, endsAt }, NOW)).toBe(
      "Ativo · intransitável",
    );
    expect(floodStatus({ ...flood, endsAt }, NOW + 60_000)).toBe(
      "Encerrado às 18:01",
    );
  });

  it("never calls a flood active or ended when nobody knows", () => {
    expect(floodStatus({ ...flood, open: false }, NOW)).toBe(
      "Sem horário de fim informado",
    );
    expect(floodStatus({ ...flood, startsAt: ago(25 * 60) }, NOW)).toBe(
      "Sem horário de fim informado",
    );
  });
});

describe("startText", () => {
  it("gives the start in Brasília time, with the day when it isn't today", () => {
    expect(startText(flood, NOW)).toBe("Início às 17:00");
    expect(startText({ ...flood, startsAt: ago(20 * 60) }, NOW)).toBe(
      "Início em 15 de dez., 22:00",
    );
  });
});

describe("whereText", () => {
  it("leaves out what CGE didn't say", () => {
    expect(whereText(flood)).toBe("Referência: AV NSRA DO O · Sentido: AMBOS");
    expect(whereText({ ...flood, direction: null })).toBe(
      "Referência: AV NSRA DO O",
    );
    expect(whereText({ ...flood, direction: null, reference: null })).toBe("");
  });
});

describe("unplacedText", () => {
  it("counts the floods the map can't show", () => {
    expect(unplacedText(1)).toBe("1 alagamento sem local no mapa");
    expect(unplacedText(2)).toBe("2 alagamentos sem local no mapa");
  });
});

describe("noEndText", () => {
  it("says which are from yesterday", () => {
    const today = { ...flood, open: false };
    const yesterday = { ...flood, day: "2026-12-15" };
    expect(noEndText([today], NOW)).toBe("1 alagamento sem horário de fim");
    expect(noEndText([yesterday, yesterday], NOW)).toBe(
      "2 alagamentos de ontem sem horário de fim",
    );
    expect(noEndText([today, yesterday], NOW)).toBe(
      "2 alagamentos sem horário de fim, 1 de ontem",
    );
  });
});

describe("floodsProblem", () => {
  it("says nothing after a recent read", () => {
    expect(
      floodsProblem({ failing: false, lastSuccessAt: ago(44) }, NOW),
    ).toBeNull();
  });

  it("says when CGE was never read", () => {
    for (const failing of [true, false])
      expect(floodsProblem({ failing, lastSuccessAt: null }, NOW)).toBe(
        "Não foi possível consultar o CGE agora.",
      );
  });

  it("doesn't call a list just read old when something failed", () => {
    const partial =
      "A última consulta ao CGE falhou ou ficou incompleta: podem faltar alagamentos.";
    for (const minutes of [0, 40]) {
      const status = { failing: true, lastSuccessAt: ago(minutes) };
      expect(floodsProblem(status, NOW)).toBe(partial);
      expect(floodsProblemSpoken(status, NOW)).toBe(partial);
      expect(noFloodsText(status, [], NOW)).toBeNull();
    }
  });

  it("gives the age of old data", () => {
    expect(floodsProblem({ failing: true, lastSuccessAt: ago(46) }, NOW)).toBe(
      "Alagamentos desatualizados: última consulta há 46 min.",
    );
    expect(floodsProblem({ failing: false, lastSuccessAt: ago(60) }, NOW)).toBe(
      "Alagamentos desatualizados: última consulta há 1 h.",
    );
  });
});

describe("noFloodsText", () => {
  const ok = { failing: false, lastSuccessAt: ago(5) };
  const NONE = "Nenhum alagamento registrado pelo CGE hoje.";

  it("says there are none after a recent read of today", () => {
    expect(noFloodsText(ok, [], NOW)).toBe(NONE);
  });

  it("claims nothing when CGE is failing, old or was never read", () => {
    for (const status of [
      { failing: true, lastSuccessAt: ago(5) },
      { failing: false, lastSuccessAt: ago(46) },
      { failing: false, lastSuccessAt: null },
      { failing: true, lastSuccessAt: null },
    ])
      for (const items of [[], [{ ...flood, ...ended }]])
        expect(noFloodsText(status, items, NOW)).toBeNull();
  });

  it("claims nothing after midnight until today's first read", () => {
    const midnight = Date.parse("2026-12-17T03:00:00Z");
    const at = (ms: number) => new Date(midnight + ms).toISOString();
    const before = { failing: false, lastSuccessAt: at(-60_000) };
    const after = { failing: false, lastSuccessAt: at(0) };
    expect(noFloodsText(before, [], midnight + 600_000)).toBe(
      "O CGE ainda não foi consultado hoje.",
    );
    expect(noFloodsText(after, [], midnight + 600_000)).toBe(NONE);
  });

  it("says when none is active, without calling the streets clear", () => {
    const text = noFloodsText(ok, [{ ...flood, ...ended }], NOW);
    expect(text).toBe(
      "Nenhum alagamento consta como ativo no CGE. O ChuvaSP não avalia se as ruas já podem ser usadas.",
    );
    expect(text).not.toMatch(/segur|liberad|livre|normaliz|sem risco/i);
  });

  it("says nothing while one is active", () => {
    expect(noFloodsText(ok, [flood], NOW)).toBeNull();
  });

  it("names yesterday's open floods instead of saying there are none", () => {
    const old = {
      ...flood,
      day: "2026-12-15",
      startsAt: "2026-12-15T12:00:00.000Z",
    };
    const text =
      "2 alagamentos de ontem sem horário de fim: não se sabe se já acabaram. O ChuvaSP não avalia se as ruas já podem ser usadas.";
    expect(noFloodsText(ok, [old, old], NOW)).toBe(text);
    expect(noFloodsText(ok, [old, old, { ...flood, ...ended }], NOW)).toBe(
      text,
    );
    expect(noFloodsText(ok, [old], NOW)).toContain("se já acabou.");
  });
});

describe("floodRainText", () => {
  const rain = {
    station: "Córrego Itaquera",
    km: 0.6234,
    from: "2026-12-16T11:31:00.000Z",
    to: "2026-12-16T14:31:00.000Z",
    mm: 50,
  };

  it("names the gauge, its distance and the times", () => {
    expect(floodRainText(rain, "intersection")).toBe(
      "Entre 8:31 e 11:31, choveu 50 mm na estação Córrego Itaquera, a 0,6 km.",
    );
    expect(floodRainText({ ...rain, km: 2, mm: 12.4 }, "intersection")).toBe(
      "Entre 8:31 e 11:31, choveu 12,4 mm na estação Córrego Itaquera, a 2,0 km.",
    );
  });

  it("says that the flood may be further when only its street is known", () => {
    expect(floodRainText(rain, "street")).toBe(
      "Entre 8:31 e 11:31, choveu 50 mm na estação Córrego Itaquera, a 0,6 km ou mais.",
    );
    expect(floodRainText({ ...rain, mm: 0 }, "street")).toBe(
      "Entre 8:31 e 11:31, a estação Córrego Itaquera, a 0,6 km ou mais, não registrou chuva.",
    );
  });

  it("says only that the gauge registered none, never that it didn't rain", () => {
    expect(floodRainText({ ...rain, mm: 0 }, "intersection")).toBe(
      "Entre 8:31 e 11:31, a estação Córrego Itaquera, a 0,6 km, não registrou chuva.",
    );
  });

  it("never says 0,0 km", () => {
    const near = { ...rain, km: 0.0999 };
    const dry = { ...near, mm: 0 };
    expect(floodRainText(near, "intersection")).toBe(
      "Entre 8:31 e 11:31, choveu 50 mm na estação Córrego Itaquera, a menos de 100 m.",
    );
    expect(floodRainText(dry, "intersection")).toBe(
      "Entre 8:31 e 11:31, a estação Córrego Itaquera, a menos de 100 m, não registrou chuva.",
    );
    expect(floodRainText(near, "street")).toBe(
      "Entre 8:31 e 11:31, choveu 50 mm na estação Córrego Itaquera, perto dessa rua.",
    );
    expect(floodRainText(dry, "street")).toBe(
      "Entre 8:31 e 11:31, a estação Córrego Itaquera, perto dessa rua, não registrou chuva.",
    );
    expect(floodRainText({ ...rain, km: 0.1 }, "intersection")).toContain(
      "a 0,1 km.",
    );
  });

  it("gives the clock times of a period that crosses midnight", () => {
    const over = (from: string, to: string) =>
      floodRainText({ ...rain, from, to }, "intersection");
    expect(
      over("2026-12-16T01:10:00.000Z", "2026-12-16T04:10:00.000Z"),
    ).toStartWith("Entre 22:10 e 1:10, ");
    expect(
      over("2026-12-16T00:10:00.000Z", "2026-12-16T03:10:00.000Z"),
    ).toStartWith("Entre 21:10 e 0:10, ");
  });
});
