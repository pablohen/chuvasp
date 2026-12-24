import type { Flood, SourceStatus } from "~/features/rain/schemas";
import { formatAgo, isStale } from "~/features/rain/view";
import { shortMoment } from "~/lib/dates";
import { floodPhase } from "./active";
import { dayOf } from "./days";
import type { FloodIcon } from "./icons";
import type { FloodRain } from "./rain";

/** Always beside the list: a street missing from it may still be flooded. */
export const COVERAGE =
  "Só a cidade de São Paulo, e só o que foi informado ao CGE.";
/** Where the floods aren't known: only the capital has a list. */
export const NO_FLOOD_DATA = "Alagamentos: só há dados da cidade de São Paulo.";
export const FLOODS_UNKNOWN_HERE = `${NO_FLOOD_DATA} Aqui, não se sabe.`;
/** The same, under a title that already says "Alagamentos". */
export const FLOODS_UNKNOWN =
  "Só há dados da cidade de São Paulo. Aqui, não se sabe.";
export const APPROXIMATE =
  "Local aproximado: o ponto exato nesta rua não é conhecido.";
/** The legend's word on lines. */
export const LINE_MEANING = "Linha: o ponto exato na rua não é conhecido.";
/** The legend's words, also on a day's page. */
export const ICON_LABELS: Record<FloodIcon, string> = {
  impassable: "Intransitável",
  passable: "Transitável",
  unknown: "Sem horário de fim",
  ended: "Encerrado",
};
export const UNPLACED = "Sem local no mapa";

const BRT = { timeZone: "America/Sao_Paulo" } as const;
const CLOCK = new Intl.DateTimeFormat("pt-BR", { ...BRT, timeStyle: "short" });

/** "8:31". */
const SHORT_CLOCK = new Intl.DateTimeFormat("pt-BR", {
  ...BRT,
  hour: "numeric",
  minute: "2-digit",
});
const MM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const KM = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** "às 17:16", or "em 15 de dez., 17:16" on another day. */
function moment(iso: string, nowMs: number): string {
  const at = new Date(iso);
  return dayOf(at) === dayOf(nowMs)
    ? `às ${CLOCK.format(at)}`
    : `em ${shortMoment(at)}`;
}

export function floodStatus(f: Flood, nowMs: number): string {
  const phase = floodPhase(f, nowMs);
  if (phase === "ended" && f.endsAt)
    return `Encerrado ${moment(f.endsAt, nowMs)}`;
  if (phase === "unknown") return "Sem horário de fim informado";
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

/** Above a day's list when any flood has rain. */
export const RAIN_NOTE = "Chuva medida em uma estação próxima, não na rua.";
export const RAIN_NOT_READ = "Ainda não há dados de chuva para este dia.";

/** The rain at a gauge near the flood, around its start. */
export function floodRainText(
  { station, km, from, to, mm }: FloodRain,
  precision: "intersection" | "street",
): string {
  const clock = (iso: string) => SHORT_CLOCK.format(new Date(iso));
  const when = `Entre ${clock(from)} e ${clock(to)}`;
  // Along a street, the distance is to its nearest point.
  const street = precision === "street";
  const away =
    km < 0.1
      ? street
        ? "perto dessa rua"
        : "a menos de 100 m"
      : `a ${KM.format(km)} km${street ? " ou mais" : ""}`;
  return mm === 0
    ? `${when}, a estação ${station}, ${away}, não registrou chuva.`
    : `${when}, choveu ${MM.format(mm)} mm na estação ${station}, ${away}.`;
}

export const unplacedText = (count: number) =>
  `${count} ${many(count)} sem local no mapa`;

const many = (count: number) => (count === 1 ? "alagamento" : "alagamentos");

/** "31 alagamentos ativos", or "Mais 26 alagamentos ativos" for the rest. */
export const activeText = (count: number) =>
  `${count} ${many(count)} ${count === 1 ? "ativo" : "ativos"}`;

/** "17 alagamentos de ontem sem horário de fim". */
export function noEndText(floods: Flood[], nowMs: number): string {
  const count = floods.length;
  const today = dayOf(nowMs);
  const old = floods.filter((f) => f.day < today).length;
  if (old === count && old > 0)
    return `${count} ${many(count)} de ontem sem horário de fim`;
  return `${count} ${many(count)} sem horário de fim${old ? `, ${old} de ontem` : ""}`;
}

export const endedText = (count: number) =>
  `${count} ${many(count)} ${count === 1 ? "encerrado" : "encerrados"} hoje`;

/** How many floods the nearest ones leave out; null if none. */
export function moreText({
  active,
  unknown,
}: {
  active: number;
  unknown: number;
}): string | null {
  const parts = [
    active && `${active} ${active === 1 ? "ativo" : "ativos"}`,
    unknown && `${unknown} sem horário de fim`,
  ].filter(Boolean);
  return parts.length > 0
    ? `E mais ${parts.join(" e ")}, mais ${active + unknown === 1 ? "distante" : "distantes"}.`
    : null;
}

/** For the folded part of the nearest ones. */
export const nearText = (count: number) =>
  `${count} ${many(count)} ${count === 1 ? "próximo" : "próximos"}`;

export const AREAS_NOTE =
  "Só para a capital: estimativa da Prefeitura de São Paulo para uma chuva que ocorre, em média, uma vez a cada 100 anos. Não mostra onde está alagado agora, e fora dela também pode alagar.";
/** While the source doesn't cover the whole city. */
export const AREAS_LIMIT = "Só nas bacias já estudadas pela Prefeitura.";
/** Outside Greater São Paulo, where an empty map would look like no risk. */
export const AREAS_UNKNOWN_HERE =
  "Nesta região não há estimativa: não se sabe onde pode alagar.";
export const AREAS_FAILED =
  "Parte das áreas estimadas não carregou: o mapa está incompleto.";

/** Today's or yesterday's page wasn't read, but the list isn't old. */
const PARTIAL =
  "A última consulta ao CGE falhou ou ficou incompleta: podem faltar alagamentos.";

/** Why the list can't be trusted right now, if so. */
export function floodsProblem(
  { failing, lastSuccessAt }: SourceStatus,
  nowMs: number,
): string | null {
  if (!lastSuccessAt) return "Não foi possível consultar o CGE agora.";
  if (isStale(lastSuccessAt, nowMs))
    return `Alagamentos desatualizados: última consulta ${formatAgo(lastSuccessAt, nowMs)}.`;
  return failing ? PARTIAL : null;
}

/** The same without the age, which would be read aloud again every minute. */
export function floodsProblemSpoken(
  status: SourceStatus,
  nowMs: number,
): string | null {
  return status.lastSuccessAt && isStale(status.lastSuccessAt, nowMs)
    ? "Alagamentos desatualizados."
    : floodsProblem(status, nowMs);
}

const NO_ADVICE = "O ChuvaSP não avalia se as ruas já podem ser usadas.";

/**
 * What to say when no flood is active. Null while one is, and while there is
 * a problem: then nobody knows. A read from before midnight says nothing
 * about today. Yesterday's open floods are named: CGE still has them as active.
 */
export function noFloodsText(
  status: SourceStatus,
  floods: Flood[],
  nowMs: number,
): string | null {
  if (!status.lastSuccessAt || floodsProblem(status, nowMs)) return null;
  if (floods.some((f) => floodPhase(f, nowMs) === "active")) return null;
  if (dayOf(Date.parse(status.lastSuccessAt)) !== dayOf(nowMs))
    return "O CGE ainda não foi consultado hoje.";
  const unknown = floods.filter((f) => floodPhase(f, nowMs) === "unknown");
  if (unknown.some((f) => f.day < dayOf(nowMs)))
    return `${noEndText(unknown, nowMs)}: não se sabe se já ${unknown.length === 1 ? "acabou" : "acabaram"}. ${NO_ADVICE}`;
  return floods.length > 0
    ? `Nenhum alagamento consta como ativo no CGE. ${NO_ADVICE}`
    : "Nenhum alagamento registrado pelo CGE hoje.";
}
