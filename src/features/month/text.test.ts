import { describe, expect, it } from "bun:test";
import { monthText, USUAL_NOTE, verdictOf } from "./text";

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

it("calls the usual an estimate, and says where it is weak", () => {
  expect(USUAL_NOTE).toBe(
    "Usual: média estimada de 1991 a 2020, a partir de satélites e pluviômetros. Pode diferir da chuva de cada bairro, sobretudo no litoral e na serra.",
  );
});
