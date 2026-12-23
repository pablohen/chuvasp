import { plain } from "~/features/warnings/parsed";

/** Street types, with CGE's abbreviations. */
const TYPES: Record<string, string> = {
  AC: "ACESSO",
  AL: "ALAMEDA",
  AV: "AVENIDA",
  ES: "ESTRADA",
  EST: "ESTRADA",
  LG: "LARGO",
  PA: "PASSARELA",
  PC: "PRACA",
  PTE: "PONTE",
  R: "RUA",
  ROD: "RODOVIA",
  TN: "TUNEL",
  TV: "TRAVESSA",
  VD: "VIADUTO",
};
const TYPE_NAMES = new Set(Object.values(TYPES));

/**
 * Titles as CGE shortens them. Leave out any that could mean two things, such
 * as D for Dom and Dona: a name left unread isn't found, but one read wrongly
 * could be another street.
 */
const WORDS: Record<string, string> = {
  ALM: "ALMIRANTE",
  ARQ: "ARQUITETO",
  BR: "BARAO",
  BRA: "BARONESA",
  BRIG: "BRIGADEIRO",
  CAP: "CAPITAO",
  CAPM: "CAPITAO MOR",
  CARD: "CARDEAL",
  CD: "CONDE",
  CDSSA: "CONDESSA",
  CEL: "CORONEL",
  COMEN: "COMENDADOR",
  CONS: "CONSELHEIRO",
  DEL: "DELEGADO",
  DEP: "DEPUTADO",
  DES: "DESEMBARGADOR",
  DESEM: "DESEMBARGADOR",
  DR: "DOUTOR",
  DRA: "DOUTORA",
  EMB: "EMBAIXADOR",
  ENG: "ENGENHEIRO",
  GAL: "GENERAL",
  GEN: "GENERAL",
  GOV: "GOVERNADOR",
  JORN: "JORNALISTA",
  MAEST: "MAESTRO",
  MAJ: "MAJOR",
  MAL: "MARECHAL",
  MARQ: "MARQUES",
  MIN: "MINISTRO",
  NSRA: "NOSSA SENHORA",
  PDE: "PADRE",
  PE: "PADRE",
  PREF: "PREFEITO",
  PRES: "PRESIDENTE",
  PROF: "PROFESSOR",
  PROFA: "PROFESSORA",
  REG: "REGENTE",
  SARG: "SARGENTO",
  SEN: "SENADOR",
  STA: "SANTA",
  STO: "SANTO",
  TEN: "TENENTE",
  VER: "VEREADOR",
  VISC: "VISCONDE",
};

const LINKING = new Set(["DE", "DA", "DO", "DOS", "DAS", "E"]);

export type Heading = "north" | "south" | "east" | "west";

/**
 * Which way the traffic of the riverside highways goes, by river: in the codes
 * CGE puts in their names (ASCB is Ayrton Senna to Castelo Branco, INTCB is
 * Interlagos to Castelo Branco), and in the text of its direction field.
 */
const HEADINGS: Record<string, [heading: Heading, sign: RegExp][]> = {
  TIETE: [
    ["west", /\bASCB\b|^A SENNA\/C/],
    ["east", /\bCBAS\b|^(CASTELO|C BRANCO)[^/]*\/A SENNA/],
  ],
  PINHEIROS: [
    ["north", /\bINTCB\b|^INTERLAGOS\/C/],
    ["south", /\bCBINT\b|^(CASTELO|C BRANCO)[^/]*\/INTERLAGOS/],
  ],
};

/** The carriageways of the riverside highways. */
const CARRIAGEWAY = /\b(ASCB|CBAS|INTCB|CBINT|EXPRESSA|CENTRAL|LOCAL|PISTA)\b/g;

/**
 * A street's type and the rest of its name, written the same way for CGE and
 * OpenStreetMap: capitals, no accents, no "de" or "da", titles in full. The
 * type is empty when the name doesn't start with one.
 */
export function normalizeStreet(raw: string): { type: string; key: string } {
  let text = plain(raw)
    .toUpperCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/ E ARREDORES\b.*/, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  if (/^(AV |AVENIDA )?MARGINAL /.test(text)) {
    text = text.replace(CARRIAGEWAY, " ");
  }
  const words = text.split(" ").filter(Boolean);
  const first = words[0] ?? "";
  const type = TYPES[first] ?? (TYPE_NAMES.has(first) ? first : "");
  const rest = type ? words.slice(1) : words;
  const named = rest.filter((word) => !LINKING.has(word));
  const key = (named.length ? named : rest)
    // S is São before a name, but an initial anywhere else.
    .map((word, i, all) =>
      word === "S" && i === 0 && all.length > 1 ? "SAO" : (WORDS[word] ?? word),
    )
    .join(" ");
  return { type, key };
}

/** The river of a highway that runs on both of its banks under one name. */
const riverOf = (raw: string) =>
  /^MARGINAL (?:RIO )?(TIETE|PINHEIROS)$/.exec(normalizeStreet(raw).key)?.[1];

export const isRiverside = (raw: string) => riverOf(raw) !== undefined;

/**
 * Which way a riverside highway goes, so on which bank it is, from its name or
 * else from CGE's direction. Null when neither says.
 */
export function headingOf(
  raw: string,
  direction?: string | null,
): Heading | null {
  const signs = HEADINGS[riverOf(raw) ?? ""] ?? [];
  for (const text of [raw, direction ?? ""]) {
    const found = signs.find(([, sign]) =>
      sign.test(text.trim().toUpperCase()),
    );
    if (found) return found[0];
  }
  return null;
}

/**
 * Whether two keys differ by one letter added, dropped or changed. A number or
 * a word of one letter tells streets apart, so there a difference counts.
 */
export function isOneLetterOff(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  if (endA - start > 1 || endB - start > 1) return false;
  const changed = a.slice(start, endA) + b.slice(start, endB);
  if (!/^[A-Z]+$/.test(changed)) return false;
  const word = (s: string) =>
    s.slice(s.lastIndexOf(" ", start - 1) + 1).split(" ")[0] ?? "";
  return word(a).length > 1 && word(b).length > 1;
}
