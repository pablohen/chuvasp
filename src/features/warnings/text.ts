import { METRO_CITIES } from "~/features/rain/metro";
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

export function areaText(cities: string[]): string {
  if (cities.length === METRO_CITIES.size) return "Toda a Grande São Paulo";
  if (cities.length > MAX_NAMES) return `${cities.length} municípios`;
  return LIST.format(
    cities
      .map((code) => METRO_CITIES.get(code) ?? code)
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
  );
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
 * or last read too long ago. While there is one, "no warnings" is unknown.
 */
export function sourceProblems(
  warnings: Pick<NonNullable<NowResponse["warnings"]>, "inmet" | "cemaden">,
  nowMs: number,
): string[] {
  return (["inmet", "cemaden"] as const).flatMap((id) => {
    const { failing, lastSuccessAt } = warnings[id];
    if (!failing && !isStale(lastSuccessAt, nowMs)) return [];
    const message = `Não foi possível consultar o ${SOURCE_NAMES[id]} agora.`;
    return lastSuccessAt
      ? `${message} Última consulta: ${formatAgo(lastSuccessAt, nowMs)}.`
      : message;
  });
}
