import { describe, expect, it } from "bun:test";
import {
  headingOf,
  isOneLetterOff,
  isRiverside,
  normalizeStreet,
} from "./names";

describe("normalizeStreet", () => {
  it.each([
    ["AV NSRA DO O", "AVENIDA", "NOSSA SENHORA O"],
    ["R. VOLUNTARIOS DA PATRIA (MANDAQUI)", "RUA", "VOLUNTARIOS PATRIA"],
    ["RUA VITÓRIA e arredores", "RUA", "VITORIA"],
    ["AV MARQ DE SAO VICENTE", "AVENIDA", "MARQUES SAO VICENTE"],
    ["R GAL JULIO MARCONDES SALGADO", "RUA", "GENERAL JULIO MARCONDES SALGADO"],
    ["MARGINAL TIETE ASCB EXPRESSA", "", "MARGINAL TIETE"],
  ])("reads CGE's %s", (raw, type, key) => {
    expect(normalizeStreet(raw)).toEqual({ type, key });
  });

  it("gives CGE's spelling and OpenStreetMap's the same key", () => {
    for (const [cge, osm] of [
      ["AV. NSRA. DE. SABARA", "Avenida Nossa Senhora de Sabará"],
      ["R BRA DE PORTO CARREIRO", "Rua Baronesa de Porto Carreiro"],
      ["R. BR. DO. BANANAL", "Rua Barão do Bananal"],
      ["R. CAPM GONCALO MONTEIRO", "Rua Capitão-Mor Gonçalo Monteiro"],
      ["AV CD.DE FRONTIN", "Avenida Conde de Frontin"],
      ["PC. S. VITO", "Praça São Vito"],
      ["PTE DOS REMEDIOS-CARMEN", "Ponte dos Remédios - Carmen"],
      ["MARGINAL PINHEIROS INTCB", "Marginal Pinheiros (Expressa)"],
    ] as const) {
      expect(normalizeStreet(cge)).toEqual(normalizeStreet(osm));
    }
  });

  it("drops a carriageway only from the riverside highways", () => {
    expect(normalizeStreet("Avenida Central").key).toBe("CENTRAL");
    expect(normalizeStreet("Avenida Marginal Tietê (Local)").key).toBe(
      "MARGINAL TIETE",
    );
  });

  it("keeps streets named after one letter", () => {
    expect(normalizeStreet("Rua E").key).toBe("E");
    expect(normalizeStreet("Rua S").key).toBe("S");
  });

  it("gives an empty key for an empty name", () => {
    expect(normalizeStreet("")).toEqual({ type: "", key: "" });
    expect(normalizeStreet("(BOM RETIRO)")).toEqual({ type: "", key: "" });
  });
});

describe("isRiverside", () => {
  it.each([
    ["MARGINAL TIETE (CASA VERDE)", true],
    ["AV. MARGINAL TIETE CBAS", true],
    ["MARGINAL PINHEIROS INTCB", true],
    ["AV OTAVIANO ALVES DE LIMA", false],
    ["AV MARGINAL DO ORATORIO", false],
  ])("%s: %p", (raw, expected) => {
    expect(isRiverside(raw)).toBe(expected);
  });
});

describe("headingOf", () => {
  it.each([
    ["MARGINAL TIETE ASCB EXPRESSA", null, "west"],
    ["MARGINAL TIETE CBAS CENTRAL (CASA VERDE)", null, "east"],
    ["AV. MARGINAL TIETE CBAS", null, "east"],
    ["AV MARGINAL TIETE CBAS", null, "east"],
    ["AVENIDA MARGINAL TIETE CBAS", null, "east"],
    ["MARGINAL PINHEIROS INTCB", null, "north"],
    ["MARGINAL PINHEIROS CBINT", null, "south"],
    // CGE's text, when the name has no code.
    ["MARGINAL TIETE", "A SENNA/CASTELO B - CENTRAL", "west"],
    ["MARGINAL TIETE", "CASTELO B/A SENNA - EXP", "east"],
    ["MARGINAL TIETE", "C BRANCO/A SENNA - LOCAL", "east"],
    ["MARGINAL PINHEIROS", "INTERLAGOS/CASTELO", "north"],
    ["MARGINAL PINHEIROS", "CASTELO/INTERLAGOS - LOCAL", "south"],
    ["MARGINAL TIETE CBAS", "A SENNA/CASTELO B", "east"],
    // Nothing to go by, or the other river's direction.
    ["MARGINAL TIETE", null, null],
    ["MARGINAL TIETE", "AMBOS", null],
    ["MARGINAL TIETE", "MAUA/A SENNA", null],
    ["MARGINAL TIETE", "INTERLAGOS/CASTELO", null],
    ["MARGINAL PINHEIROS", "A SENNA/CASTELO B", null],
    ["AV PAULISTA", "A SENNA/CASTELO B", null],
  ] as const)("%s, %p: %p", (raw, direction, heading) => {
    expect(headingOf(raw, direction)).toBe(heading);
  });
});

describe("isOneLetterOff", () => {
  it.each([
    ["ATTILIO FONTANA", "ATILIO FONTANA", true],
    ["ATILIO FONTANA", "ATTILIO FONTANA", true],
    ["PIQUERI JOELMIR BETING", "PIQUERI JOELMIR BETINK", true],
    ["MARIA COELHO", "MARIA COELHO", false],
    ["MARIA COELHO", "MARIO COELHA", false],
    ["ONZE JUNHO 11", "ONZE JUNHO 12", false],
    ["JARDIM FLORES 1", "JARDIM FLORES", false],
    ["PROJETADA A", "PROJETADA B", false],
  ])("%s and %s: %p", (a, b, expected) => {
    expect(isOneLetterOff(a, b)).toBe(expected);
  });
});
