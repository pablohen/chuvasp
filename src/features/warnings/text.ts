import { CITIES } from "~/features/area/cities";
import {
  DEFAULT_SCOPE,
  type Scope,
  scopePhrase,
} from "~/features/area/regions";
import type { NowResponse, Warning } from "~/features/rain/schemas";
import { formatAgo, isStale } from "~/features/rain/view";
import { shortMoment } from "~/lib/dates";
import { warningPhase } from "./active";

export const SOURCE_NAMES: Record<Warning["source"], string> = {
  inmet: "INMET",
  cemaden: "Cemaden",
};

const LIST = new Intl.ListFormat("pt-BR");
const MAX_NAMES = 3;

/** Where a warning applies, given the cities it has in the scope. */
export function areaText(cities: string[], scope: Scope): string {
  const listed = new Set(cities);
  const whole = [...CITIES.values()].every(
    ({ code, region }) =>
      (scope !== "state" && region !== scope) || listed.has(code),
  );
  if (whole)
    return scope === "state"
      ? `Todo ${scopePhrase(scope)}`
      : `Toda ${scopePhrase(scope)}`;
  const names = cities.flatMap((code) => CITIES.get(code)?.name ?? []);
  if (cities.length > MAX_NAMES || names.length < cities.length)
    return `${cities.length} municípios`;
  return LIST.format(names.sort((a, b) => a.localeCompare(b, "pt-BR")));
}

export const noneText = (scope: Scope): string =>
  `Nenhum aviso de chuva ou deslizamento em vigor para ${scopePhrase(scope)}.`;

/** How many are in force outside the region shown; null for none. */
export function elsewhereText(
  warnings: Warning[],
  nowMs: number,
): string | null {
  const count = warnings.filter(
    (w) => warningPhase(w, nowMs) === "active",
  ).length;
  if (count === 0) return null;
  return `${count} ${count === 1 ? "aviso" : "avisos"} em vigor em outras regiões do estado.`;
}

const moment = (iso: string) => shortMoment(new Date(iso));

export function timesText(w: Warning, nowMs: number): string {
  // Cemaden gives no end.
  if (w.source === "cemaden" || !w.endsAt)
    return w.startsAt
      ? `Emitido em ${moment(w.startsAt)}`
      : `Visto pela primeira vez em ${moment(w.firstSeenAt)}`;
  return w.startsAt && warningPhase(w, nowMs) === "upcoming"
    ? `De ${moment(w.startsAt)} até ${moment(w.endsAt)}`
    : `Até ${moment(w.endsAt)}`;
}

/**
 * One message per source that can't be trusted right now: failing, never read
 * or last read too long ago. One more when they didn't cover the scope. While
 * there is one, "no warnings" is unknown.
 */
export function sourceProblems(
  warnings: Pick<
    NonNullable<NowResponse["warnings"]>,
    "inmet" | "cemaden" | "statewide"
  >,
  nowMs: number,
  scope: Scope,
): string[] {
  const failed = (["inmet", "cemaden"] as const).flatMap((id) => {
    const { failing, lastSuccessAt } = warnings[id];
    if (!failing && !isStale(lastSuccessAt, nowMs)) return [];
    const message = `Não foi possível consultar o ${SOURCE_NAMES[id]} agora.`;
    return lastSuccessAt
      ? `${message} Última consulta: ${formatAgo(lastSuccessAt, nowMs)}.`
      : message;
  });
  return warnings.statewide || scope === DEFAULT_SCOPE
    ? failed
    : [
        ...failed,
        "Os avisos de fora da Grande São Paulo ainda não foram consultados.",
      ];
}

/**
 * What leads to the warnings from further up the panel. Null only when none is
 * in force and both sources were read recently, for the scope too.
 */
export function warningsLine(
  warnings: NonNullable<NowResponse["warnings"]>,
  nowMs: number,
  scope: Scope,
): string | null {
  const count = warnings.items.filter(
    (w) => warningPhase(w, nowMs) === "active",
  ).length;
  const unread = sourceProblems(warnings, nowMs, scope).length > 0;
  if (count === 0)
    return unread
      ? "Não foi possível consultar todos os avisos oficiais."
      : null;
  const inForce =
    count === 1
      ? "1 aviso oficial em vigor."
      : `${count} avisos oficiais em vigor.`;
  return unread
    ? `${inForce} Pode haver outros: não foi possível consultar todos.`
    : inForce;
}
