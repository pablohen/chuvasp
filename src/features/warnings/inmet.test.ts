import { describe, expect, it } from "bun:test";
import fixture from "./fixtures/inmet.json";
import state from "./fixtures/inmet-state.json";
import { parseInmet } from "./inmet";

const storm = fixture.hoje.find((w) => w.id_aviso === 28963)!;
/** Only this warning, with some fields changed. */
const parseOne = (changes: Record<string, unknown>) =>
  parseInmet({ hoje: [{ ...storm, ...changes }], futuro: [] });

describe("parseInmet", () => {
  it("keeps the state's rain warnings", () => {
    const warnings = parseInmet(fixture);
    // Not the heat wave (28966) nor the warning for Amapá (28944).
    expect(warnings.map((w) => w.id)).toEqual(["inmet:28963", "inmet:28955"]);
    expect(warnings[0]).toMatchObject({
      source: "inmet",
      event: "Tempestade",
      severity: 1,
      severityLabel: "Perigo Potencial",
      startsAt: new Date("2026-12-23T12:00:00Z"),
      endsAt: new Date("2026-12-24T02:59:00Z"),
    });
    expect(warnings[0]?.cities).toContain("3550308");
    expect(warnings[0]?.risks[0]).toStartWith("Chuva entre 20 e 30 mm/h");
  });

  it("keeps every city of the state that a warning names", () => {
    const warnings = parseInmet(state);
    // Not the heat wave (28966), over 496 cities.
    expect(warnings.map((w) => [w.id, w.cities.length])).toEqual([
      ["inmet:28958", 428],
    ]);
    expect(warnings[0]?.cities).toContain("3509502");
  });

  it("stores only the state's cities, once each", () => {
    const [warning] = parseOne({ geocodes: "1600105,3509502, 3509502" });
    expect(warning?.cities).toEqual(["3509502"]);
  });

  it("merges a repeated warning, keeping the newest version", () => {
    const older = { ...storm, id_sequencia: 9, severidade: "Perigo" };
    const newer = { ...storm, id_sequencia: 10, severidade: "Grande Perigo" };
    for (const [a, b] of [
      [older, newer],
      [newer, older],
    ]) {
      const warnings = parseInmet({ hoje: [a], futuro: [b] });
      expect(warnings.map((w) => w.severity)).toEqual([3]);
    }
  });

  it("never falls back to an older version of a closed or moved warning", () => {
    for (const change of [{ encerrado: true }, { geocodes: "1600105" }]) {
      const newer = { ...storm, id_sequencia: 2, ...change };
      expect(parseInmet({ hoje: [storm], futuro: [newer] })).toEqual([]);
    }
  });

  it("drops events unrelated to rain, whatever the accents and case", () => {
    for (const descricao of [
      "Onda de Calor",
      "ONDA DE FRIO",
      "Baixa Umidade",
      "Declinio de temperatura",
      "Declínio de Temperatura",
      "geada",
    ])
      expect(parseOne({ descricao })).toEqual([]);
  });

  it("shows an event it doesn't know", () => {
    expect(parseOne({ descricao: "Tornado" })[0]?.event).toBe("Tornado");
  });

  it("reads the severity", () => {
    const read = (severidade: string) => {
      const [w] = parseOne({ severidade });
      return [w?.severity, w?.severityLabel];
    };
    expect(read("Perigo Potencial")).toEqual([1, "Perigo Potencial"]);
    expect(read("Perigo")).toEqual([2, "Perigo"]);
    expect(read("Grande Perigo")).toEqual([3, "Grande Perigo"]);
    expect(read("Atenção")).toEqual([2, "Atenção"]);
  });

  it("accepts no warnings at all", () => {
    expect(parseInmet({ hoje: [], futuro: [] })).toEqual([]);
  });

  it("throws on a strange response", () => {
    expect(() => parseInmet({ hoje: [] })).toThrow();
    expect(() => parseInmet({ futuro: [] })).toThrow();
    expect(() => parseInmet([])).toThrow();
    expect(() => parseOne({ geocodes: undefined })).toThrow();
    expect(() => parseOne({ geocodes: "3550308;3547809" })).toThrow();
    expect(() => parseOne({ inicio: "23/12/2026 09:00" })).toThrow();
    expect(() => parseOne({ fim: "2026-13-45 09:00" })).toThrow();
  });
});
