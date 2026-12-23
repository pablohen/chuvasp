import { describe, expect, it } from "bun:test";
import { headingOf, isOneLetterOff, normalizeStreet } from "./names";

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

describe("headingOf", () => {
  it.each([
    ["MARGINAL TIETE ASCB EXPRESSA", "west"],
    ["MARGINAL TIETE CBAS CENTRAL (CASA VERDE)", "east"],
    ["MARGINAL PINHEIROS INTCB", "north"],
    ["MARGINAL PINHEIROS CBINT", "south"],
    ["MARGINAL TIETE", null],
    ["AV PAULISTA", null],
  ] as const)("%s: %p", (raw, heading) => {
    expect(headingOf(raw)).toBe(heading);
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
