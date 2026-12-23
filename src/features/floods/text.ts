import type { Flood, SourceStatus } from "~/features/rain/schemas";
import { formatAgo, isStale } from "~/features/rain/view";
import { shortMoment } from "~/lib/dates";
import { floodPhase } from "./active";

/** Always beside the list: a street missing from it may still be flooded. */
export const COVERAGE =
  "Só a cidade de São Paulo, e só o que foi informado ao CGE.";
export const APPROXIMATE =
  "Local aproximado: o ponto exato nesta rua não é conhecido.";
/** The legend's word on lines. */
export const LINE_MEANING = "Linha: o ponto exato na rua não é conhecido.";
export const UNPLACED = "Sem local no mapa";

const BRT = { timeZone: "America/Sao_Paulo" } as const;
/** Swedish dates are ISO ones: "2026-12-16". */
const DAY = new Intl.DateTimeFormat("sv-SE", { ...BRT, dateStyle: "short" });
const CLOCK = new Intl.DateTimeFormat("pt-BR", { ...BRT, timeStyle: "short" });

/** The day in Brasília, as in `Flood["day"]`. */
export const dayOf = (at: string | number) => DAY.format(new Date(at));

/** "às 17:16", or "em 15 de dez., 17:16" on another day. */
function moment(iso: string, nowMs: number): string {
  const at = new Date(iso);
  return dayOf(iso) === dayOf(nowMs)
    ? `às ${CLOCK.format(at)}`
    : `em ${shortMoment(at)}`;
}

export function floodStatus(f: Flood, nowMs: number): string {
  if (f.endsAt) return `Encerrado ${moment(f.endsAt, nowMs)}`;
  if (floodPhase(f, nowMs) === "unknown") return "Sem horário de fim informado";
  return `Ativo · ${f.passable ? "transitável" : "intransitável"}`;
}

export const startText = (f: Flood, nowMs: number) =>
  `Início ${moment(f.startsAt, nowMs)}`;

export function whereText({ reference, direction }: Flood): string {
  return [
    reference && `Referência: ${reference}`,
    direction && `Sentido: ${direction}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const unplacedText = (count: number) =>
  `${count} ${many(count)} sem local no mapa`;

const many = (count: number) => (count === 1 ? "alagamento" : "alagamentos");

/** "31 alagamentos ativos", or "Mais 26 alagamentos ativos" for the rest. */
export const activeText = (count: number) =>
  `${count} ${many(count)} ${count === 1 ? "ativo" : "ativos"}`;
export const noEndText = (count: number) =>
  `${count} ${many(count)} sem horário de fim`;

/** Why the list can't be trusted right now, if so. */
export function floodsProblem(
  { failing, lastSuccessAt }: SourceStatus,
  nowMs: number,
): string | null {
  if (!lastSuccessAt) return "Não foi possível consultar o CGE agora.";
  return failing || isStale(lastSuccessAt, nowMs)
    ? `Alagamentos desatualizados: última consulta ${formatAgo(lastSuccessAt, nowMs)}.`
    : null;
}

/**
 * What to say when no flood is active. Null while one is, and while there is
 * a problem: then nobody knows. A read from before midnight says nothing
 * about today.
 */
export function noFloodsText(
  status: SourceStatus,
  floods: Flood[],
  nowMs: number,
): string | null {
  if (!status.lastSuccessAt || floodsProblem(status, nowMs)) return null;
  if (floods.some((f) => floodPhase(f, nowMs) === "active")) return null;
  if (dayOf(status.lastSuccessAt) !== dayOf(nowMs))
    return "O CGE ainda não foi consultado hoje.";
  return floods.length > 0
    ? "Nenhum alagamento consta como ativo no CGE. O ChuvaSP não avalia se as ruas já podem ser usadas."
    : "Nenhum alagamento registrado pelo CGE hoje.";
}
