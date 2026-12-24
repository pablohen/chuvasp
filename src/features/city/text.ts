import { type RegionSlug, scopePhrase } from "~/features/area/regions";
import { formatAgo } from "~/features/rain/view";
import { shortMoment } from "~/lib/dates";

const MM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export const NOT_COLLECTED = "Os dados ainda não foram coletados.";
export const WARNINGS_UNKNOWN =
  "Não foi possível consultar os avisos oficiais agora.";

/** "Região de Campinas", "Grande São Paulo". */
export function regionTitle(region: RegionSlug): string {
  const phrase = scopePhrase(region).replace(/^a /, "");
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** Missing is never zero. */
export const mmText = (mm: number | null): string =>
  mm === null ? "Sem dados" : `${MM.format(mm)} mm`;

/** From the middle of a city's box: more digits would promise too much. */
export const distanceText = (km: number): string =>
  `a ${MM.format(Math.max(1, Math.round(km)))} km`;

/** For the stations that a long list folds away; `silent` have no data. */
export const moreText = (count: number, silent = 0): string =>
  count === 1
    ? `Mostrar a outra estação${silent ? " (sem dados)" : ""}`
    : `Mostrar as outras ${count} estações${silent ? ` (${silent} sem dados)` : ""}`;

/** "há 5 min (22 de dez., 18:00)". */
export const momentText = (iso: string, nowMs: number): string =>
  `${formatAgo(iso, nowMs)} (${shortMoment(new Date(iso))})`;

export const noStationText = (city: string, hasNearest: boolean): string =>
  `Nenhuma estação de chuva em ${city}.${hasNearest ? " Estas são as mais próximas:" : ""}`;

export const noWarningText = (city: string): string =>
  `Nenhum aviso de chuva ou deslizamento em vigor para ${city}.`;

export const noRiverText = (city: string): string =>
  `Nenhuma estação de nível de rio em ${city}.`;
