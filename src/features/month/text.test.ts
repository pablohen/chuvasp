import { describe, expect, it } from "bun:test";
import {
  hasEnoughDays,
  monthLine,
  monthText,
  USUAL_NOTE,
  verdictOf,
} from "./text";

type Input = Parameters<typeof verdictOf>;

const station = (rest: Partial<Input[0]> = {}): Input[0] => ({
  id: "1",
  mm: 96,
  days: 14,
  usual: 200,
  rough: false,
  suspect: false,
  ...rest,
});
/** 14 of 31 days are over. */
const current: Input[1] = {
  month: "2027-01",
  until: "2027-01-14",
  elapsed: 14,
  length: 31,
};
const last: Input[1] = {
  month: "2026-12",
  until: "2026-12-31",
  elapsed: 31,
  length: 31,
};
const NOON = Date.parse("2027-01-15T15:00:00Z");

describe("verdictOf", () => {
  for (const [name, month, rest, verdict] of [
    ["passed the whole month's usual", current, { mm: 251 }, "passed"],
    ["not by enough yet", current, { mm: 240 }, null],
    ["exactly 25% more", current, { mm: 250 }, null],
    ["passed with days missing", current, { mm: 251, days: 9 }, "passed"],
    ["low, but the month isn't over", current, { mm: 0 }, null],
    ["above, a day missing", last, { mm: 251, days: 30 }, "above"],
    ["above, two days missing", last, { mm: 251, days: 29 }, null],
    ["below", last, { mm: 149, days: 31 }, "below"],
    ["low, two days missing", last, { mm: 149, days: 29 }, null],
    ["near", last, { mm: 220, days: 31 }, "near"],
    ["25% less", last, { mm: 150, days: 31 }, "near"],
    ["50% but 15 mm more", last, { mm: 45, days: 31, usual: 30 }, "near"],
    ["dry, 15 mm less", last, { mm: 0, days: 31, usual: 15 }, "near"],
  ] as const)
    it(`${name}: ${verdict}`, () => {
      expect(verdictOf(station(rest), month)).toBe(verdict);
    });

  it("judges no rough place, doubtful gauge or unknown usual", () => {
    for (const month of [current, last])
      for (const why of [{ rough: true }, { suspect: true }, { usual: null }])
        expect(
          verdictOf(station({ mm: 500, days: 31, ...why }), month),
        ).toBeNull();
  });
});

describe("monthText", () => {
  it("gives this month's rain so far beside the whole month's usual", () => {
    expect(monthText(station({ usual: 240 }), current, NOON)).toBe(
      "Janeiro até ontem: 96 mm, com dados de 14 de 14 dias. Usual para o mês inteiro: 240 mm.",
    );
  });

  it("names the last day read when it isn't yesterday", () => {
    // Just after midnight: the 14th is over, but not read yet.
    const month = { ...current, until: "2027-01-13" };
    expect(monthText(station({ days: 12 }), month, NOON)).toStartWith(
      "Janeiro até o dia 13: 96 mm, com dados de 12 de 13 dias.",
    );
  });

  it("stops saying yesterday in a page left open overnight", () => {
    const text = monthText(station(), current, NOON + 24 * 3600_000);
    expect(text).toStartWith("Janeiro até o dia 14: ");
  });

  it("names the first day as it is said", () => {
    const month = { ...current, until: "2027-01-01" };
    expect(monthText(station({ days: 1 }), month, NOON)).toStartWith(
      "Janeiro até o dia 1º: 96 mm, com dados de 1 de 1 dia.",
    );
  });

  it("counts a past month's days to its end, even if the last wasn't read", () => {
    const month = { ...last, until: "2026-12-30" };
    expect(monthText(station({ mm: 251, days: 30 }), month, NOON)).toBe(
      "Dezembro: 251 mm, com dados de 30 de 31 dias. Usual para o mês: 200 mm. Acima do usual.",
    );
  });

  it("counts days in Brasília", () => {
    // 23:30 on the 14th there.
    const late = Date.parse("2027-01-15T02:30:00Z");
    expect(monthText(station(), current, late)).toStartWith(
      "Janeiro até o dia 14: ",
    );
  });

  it("counts a single day in the singular", () => {
    const second = { ...current, until: "2027-01-01", elapsed: 1 };
    expect(
      monthText(station({ days: 1 }), second, Date.parse("2027-01-02T15:00Z")),
    ).toContain("Janeiro até ontem: 96 mm, com dados de 1 de 1 dia.");
  });

  it("gives the verdict of each kind of month", () => {
    expect(monthText(station({ mm: 251 }), current, NOON)).toEndWith(
      "Usual para o mês inteiro: 200 mm. Já choveu mais que o usual do mês inteiro.",
    );
    for (const [mm, verdict] of [
      [251, "Acima do usual."],
      [149, "Abaixo do usual."],
      [220, "Perto do usual."],
    ] as const)
      expect(monthText(station({ mm, days: 30 }), last, NOON)).toBe(
        `Dezembro: ${mm} mm, com dados de 30 de 31 dias. Usual para o mês: 200 mm. ${verdict}`,
      );
  });

  it("doubts the gauge instead of giving a verdict", () => {
    const text = monthText(
      station({ mm: 3.4, days: 31, suspect: true }),
      last,
      NOON,
    );
    expect(text).toBe(
      "Dezembro: 3,4 mm, com dados de 31 de 31 dias. Usual para o mês: 200 mm. Medição em dúvida: as estações vizinhas registraram muito mais chuva.",
    );
  });

  it("gives only the numbers without a verdict", () => {
    expect(
      monthText(station({ mm: 500, days: 31, rough: true }), last, NOON),
    ).toBe(
      "Dezembro: 500 mm, com dados de 31 de 31 dias. Usual para o mês: 200 mm.",
    );
  });

  it("rounds the usual, and leaves it out when unknown", () => {
    expect(monthText(station({ usual: 239.6 }), current, NOON)).toContain(
      "inteiro: 240 mm.",
    );
    expect(monthText(station({ usual: null }), current, NOON)).toBe(
      "Janeiro até ontem: 96 mm, com dados de 14 de 14 dias.",
    );
  });

  describe("with under 90% of the days", () => {
    const december = { ...last, until: "2026-12-23", elapsed: 23 };
    const november = {
      month: "2026-11",
      until: "2026-11-30",
      elapsed: 30,
      length: 30,
    };
    const EVE = Date.parse("2026-12-24T15:00:00Z");

    it("gives neither the total nor the usual", () => {
      const dry = station({ mm: 0, days: 1 });
      expect(monthText(dry, december, EVE)).toBe(
        "Dezembro até ontem: só há dados de 1 de 23 dias.",
      );
      expect(monthText(station({ days: 6 }), november, EVE)).toBe(
        "Novembro: só há dados de 6 de 30 dias.",
      );
    });

    it("starts at exactly 90%, counted to the last day read", () => {
      expect(monthText(station({ days: 26 }), november, EVE)).toBe(
        "Novembro: só há dados de 26 de 30 dias.",
      );
      expect(monthText(station({ days: 27 }), november, EVE)).toStartWith(
        "Novembro: 96 mm, com dados de 27 de 30 dias. Usual",
      );
      const month = { ...december, until: "2026-12-10" };
      expect(monthText(station({ days: 9 }), month, EVE)).toStartWith(
        "Dezembro até o dia 10: 96 mm, com dados de 9 de 10 dias. Usual",
      );
    });

    it("keeps a total that already passed the whole month's usual", () => {
      expect(monthText(station({ mm: 251, days: 9 }), december, EVE)).toBe(
        "Dezembro até ontem: 251 mm, com dados de 9 de 23 dias. Usual para o mês inteiro: 200 mm. Já choveu mais que o usual do mês inteiro.",
      );
      // A past month's is "above", which needs almost every day.
      expect(monthText(station({ mm: 251, days: 9 }), november, EVE)).toBe(
        "Novembro: só há dados de 9 de 30 dias.",
      );
    });

    it("says nothing else of a doubtful gauge", () => {
      const doubtful = station({ mm: 500, days: 6, suspect: true });
      for (const month of [december, november])
        expect(monthText(doubtful, month, EVE)).toMatch(
          /: só há dados de 6 de \d+ dias\.$/,
        );
    });
  });

  it("tells no data from no rain", () => {
    expect(monthText(undefined, current, NOON)).toBe(
      "Janeiro até ontem: sem dados.",
    );
    expect(monthText(undefined, last, NOON)).toBe("Dezembro: sem dados.");
    expect(monthText(station({ mm: 0 }), current, NOON)).toContain(
      "ontem: 0 mm, com dados",
    );
  });
});

describe("hasEnoughDays", () => {
  it("is 90% or more", () => {
    for (const [days, total, enough] of [
      [1, 1, true],
      [1, 2, false],
      [8, 9, false],
      [9, 10, true],
      [18, 20, true],
      [27, 30, true],
      [27, 31, false],
      [28, 31, true],
    ] as const)
      expect([days, total, hasEnoughDays(days, total)]).toEqual([
        days,
        total,
        enough,
      ]);
  });
});

describe("monthLine", () => {
  const few = station({ days: 5 });

  it("speaks for all the stations when none has enough days", () => {
    expect(monthLine([few, undefined], current, NOON)).toBe(
      "Janeiro até ontem: há dados de no máximo 5 de 14 dias.",
    );
    // One that passed the usual is no reason to speak of the others.
    expect(monthLine([few, station({ days: 5, mm: 251 })], current, NOON)).toBe(
      "Janeiro até ontem: há dados de no máximo 5 de 14 dias.",
    );
  });

  it("gives the most days that any of them has, to the last day read", () => {
    const month = { ...current, until: "2027-01-13" };
    const most = station({ days: 11 });
    expect(monthLine([few, most, undefined, few], month, NOON)).toBe(
      "Janeiro até o dia 13: há dados de no máximo 11 de 13 dias.",
    );
  });

  it("says when none has any day", () => {
    expect(monthLine([undefined, undefined], current, NOON)).toBe(
      "Janeiro até ontem: sem dados.",
    );
  });

  it("is left out when one station has enough, or the month is over", () => {
    expect(monthLine([few, station()], current, NOON)).toBeNull();
    expect(monthLine([few], last, NOON)).toBeNull();
  });
});

it("calls the usual an estimate, and says where it is weak", () => {
  expect(USUAL_NOTE).toBe(
    "Usual: média estimada de 1991 a 2020, a partir de satélites e pluviômetros. Pode diferir da chuva de cada bairro, sobretudo no litoral e na serra.",
  );
});
