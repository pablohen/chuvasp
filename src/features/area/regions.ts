export type RegionSlug =
  | "grande-sao-paulo"
  | "santos"
  | "campinas"
  | "sao-jose-dos-campos"
  | "sorocaba"
  | "ribeirao-preto"
  | "araraquara"
  | "bauru"
  | "marilia"
  | "sao-jose-do-rio-preto"
  | "aracatuba"
  | "presidente-prudente";

/** What the lists and the warnings are limited to. */
export type Scope = RegionSlug | "state";

/** Where the map opens; never in the URL. */
export const DEFAULT_SCOPE = "grande-sao-paulo" satisfies Scope;

/**
 * IBGE's intermediate regions, from A to Z as in the panel. Only the capital's is
 * split, by its two immediate regions, so that the metro area is one.
 */
export const REGIONS: readonly {
  slug: RegionSlug;
  name: string;
  /** IBGE's name. */
  ibge: string;
}[] = [
  { slug: "aracatuba", name: "Araçatuba", ibge: "Araçatuba" },
  { slug: "araraquara", name: "Araraquara", ibge: "Araraquara" },
  { slug: "bauru", name: "Bauru", ibge: "Bauru" },
  { slug: "campinas", name: "Campinas", ibge: "Campinas" },
  { slug: "grande-sao-paulo", name: "Grande São Paulo", ibge: "São Paulo" },
  { slug: "marilia", name: "Marília", ibge: "Marília" },
  {
    slug: "presidente-prudente",
    name: "Presidente Prudente",
    ibge: "Presidente Prudente",
  },
  { slug: "ribeirao-preto", name: "Ribeirão Preto", ibge: "Ribeirão Preto" },
  { slug: "santos", name: "Santos", ibge: "Santos" },
  {
    slug: "sao-jose-do-rio-preto",
    name: "São José do Rio Preto",
    ibge: "São José do Rio Preto",
  },
  {
    slug: "sao-jose-dos-campos",
    name: "São José dos Campos",
    ibge: "São José dos Campos",
  },
  { slug: "sorocaba", name: "Sorocaba", ibge: "Sorocaba" },
];

export const SCOPES: readonly Scope[] = [
  ...REGIONS.map((r) => r.slug),
  "state",
];

/** As in the panel's list. */
export const scopeName = (scope: Scope): string =>
  REGIONS.find((r) => r.slug === scope)?.name ?? "Todo o estado";

/** Inside a sentence: "a Grande São Paulo", "a região de Campinas". */
export const scopePhrase = (scope: Scope): string =>
  scope === "state"
    ? "o estado de São Paulo"
    : scope === DEFAULT_SCOPE
      ? "a Grande São Paulo"
      : `a região de ${scopeName(scope)}`;
