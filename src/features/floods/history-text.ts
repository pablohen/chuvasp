import type { Flood } from "~/features/rain/schemas";
import { serverTime } from "~/lib/server-time";
import { DAY_MS, dayOf, FIRST_DAY } from "./days";
import type { FloodDayResponse, FloodHistoryResponse } from "./history-schemas";

/** On every flood page. "Aqui" is a day's list, or the ranking. */
export const NOT_LISTED = "Uma rua que não aparece aqui também pode alagar.";
export const UNREAD = "Este dia ainda não foi lido.";
export const UNREAD_MEANING = "Não se sabe se houve alagamentos.";
export const NONE = "Nenhum alagamento registrado pelo CGE neste dia.";
/** A past day last read before midnight. */
export const READ_EARLY =
  "A última leitura foi antes do fim do dia: podem faltar alagamentos.";

/** Midnight in UTC, for the calendar's arithmetic only. */
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const shift = (day: string, days: number) =>
  new Date(utc(day) + days * DAY_MS).toISOString().slice(0, 10);

/** The days before and after; null outside the history. */
export function neighbours(day: string, nowMs: number) {
  return {
    before: day > FIRST_DAY ? shift(day, -1) : null,
    after: day < dayOf(nowMs) ? shift(day, 1) : null,
  };
}

const formatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options });
const DAY = {
  short: formatter({ day: "numeric", month: "short", year: "numeric" }),
  long: formatter({ day: "numeric", month: "long", year: "numeric" }),
};
const MONTH = formatter({ month: "long", year: "numeric" });
const BRT = { timeZone: "America/Sao_Paulo" } as const;
const CLOCK = new Intl.DateTimeFormat("pt-BR", { ...BRT, timeStyle: "short" });

/** "16 de dez. de 2026", or "16 de dezembro de 2026". */
export const dayText = (day: string, month: "short" | "long" = "short") =>
  DAY[month].format(utc(day));

export const coverageText = ({
  from,
  to,
  read,
  total,
}: FloodHistoryResponse["coverage"]) =>
  `De ${dayText(from)} a ${dayText(to)}: ${read} de ${total} dias lidos.`;

/** With the year: an old day may have been read long after it. */
export const readText = (readAt: string) =>
  `Última leitura: ${dayText(dayOf(Date.parse(readAt)))}, ${CLOCK.format(new Date(readAt))} (Brasília)`;

export const floodsText = (count: number) =>
  `${count} ${count === 1 ? "alagamento" : "alagamentos"}`;
/** On today's page, which lists only what began today. */
export const openBeforeText = (count: number) =>
  `${floodsText(count)} de ontem que o CGE ainda não encerrou`;
export const daysText = (count: number) =>
  `${count} ${count === 1 ? "dia" : "dias"}`;
export const timesText = ({
  days,
  floods,
}: Pick<FloodHistoryResponse["streets"][number], "days" | "floods">) =>
  `Em ${daysText(days)}, ${floodsText(floods)}`;

type Month = {
  /** "2026-12". */
  month: string;
  /** "Dezembro de 2026". */
  title: string;
  floods: number;
  days: FloodHistoryResponse["days"];
};

/** The days in the order they came: newest first. */
export function byMonth(days: FloodHistoryResponse["days"]): Month[] {
  const months: Month[] = [];
  for (const day of days) {
    const month = day.day.slice(0, 7);
    let last = months.at(-1);
    if (last?.month !== month) {
      const title = MONTH.format(utc(`${month}-01`));
      last = {
        month,
        title: title[0]?.toUpperCase() + title.slice(1),
        floods: 0,
        days: [],
      };
      months.push(last);
    }
    last.days.push(day);
    last.floods += day.count;
  }
  return months;
}

/**
 * The time by the server's clock: which day is today must not depend on the
 * browser's. `receivedMs` is when the response arrived, by the browser's.
 */
export function serverNow(
  data: Pick<FloodDayResponse, "generatedAt" | "readAt"> | undefined,
  receivedMs: number,
  nowMs: number,
): number {
  if (data?.generatedAt) return serverTime(data.generatedAt, receivedMs, nowMs);
  // The day can't have been read in the future.
  return data?.readAt ? Math.max(nowMs, Date.parse(data.readAt)) : nowMs;
}

/**
 * A day's floods and the moment to describe them at. Today's are as on the
 * map. A past day is over, so a flood CGE left open has no known end, however
 * recent it is, unless CGE gave one still to come. Times are told from that
 * day.
 */
export function floodsOfDay(
  day: string,
  items: Flood[],
  nowMs: number,
): { floods: Flood[]; atMs: number } {
  if (day === dayOf(nowMs)) return { floods: items, atMs: nowMs };
  return {
    floods: items.map((f) =>
      f.open && !(f.endsAt && Date.parse(f.endsAt) > nowMs)
        ? { ...f, open: false }
        : f,
    ),
    // Noon in Brasília.
    atMs: Date.parse(`${day}T12:00:00-03:00`),
  };
}
