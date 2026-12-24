import { DAY_MS, dayOf } from "../floods/days";
import type { RainMonth } from "../city/schemas";
import { mmText } from "../city/text";

type MonthStation = RainMonth["stations"][number];
type Period = Omit<RainMonth, "stations">;

export type Verdict = "passed" | "above" | "below" | "near" | null;

/** A difference counts only when it is over both of these. */
const MARGIN_SHARE = 0.25;
const MARGIN_MM = 20;
/** The share of the days that a total needs: less would look like little rain. */
const MIN_SHARE = 0.9;
/** How many days a judged month may lack. */
const MAX_MISSING = 1;

const VERDICTS: Record<NonNullable<Verdict>, string> = {
  passed: "Já choveu mais que o usual do mês inteiro.",
  above: "Acima do usual.",
  below: "Abaixo do usual.",
  near: "Perto do usual.",
};
const SUSPECT =
  "Medição em dúvida: as estações vizinhas registraram muito mais chuva.";
export const USUAL_NOTE =
  "Usual: média estimada de 1991 a 2020, a partir de satélites e pluviômetros. Pode diferir da chuva de cada bairro, sobretudo no litoral e na serra.";

const MONTH = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
});

const isOver = ({ elapsed, length }: Period) => elapsed >= length;
const nameOf = ({ month }: Period) => {
  const name = MONTH.format(Date.parse(`${month}-01`));
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
};
/** This month's days up to the last one read, or all of a past month's. */
const daysIn = (month: Period) =>
  isOver(month) ? month.length : Number(month.until.slice(8));

export const hasEnoughDays = (days: number, total: number): boolean =>
  days >= MIN_SHARE * total;

/** What the station's rain says beside the usual, if anything. */
export function verdictOf(station: MonthStation, month: Period): Verdict {
  const { mm, days, usual, rough, suspect } = station;
  if (usual === null || rough || suspect) return null;
  const more = mm - usual;
  const differs =
    Math.abs(more) > MARGIN_SHARE * usual && Math.abs(more) > MARGIN_MM;
  // Missing days could only add rain, so they don't matter here.
  if (!isOver(month)) return differs && more > 0 ? "passed" : null;
  if (days < month.length - MAX_MISSING) return null;
  if (!differs) return "near";
  return more > 0 ? "above" : "below";
}

/** "Dezembro até ontem", or "Dezembro" when it is over. */
function periodText(month: Period, nowMs: number): string {
  if (isOver(month)) return nameOf(month);
  const lastDay = Number(month.until.slice(8));
  const until =
    month.until === dayOf(nowMs - DAY_MS)
      ? "ontem"
      : `o dia ${lastDay === 1 ? "1º" : lastDay}`;
  return `${nameOf(month)} até ${until}`;
}

/** `station` is undefined when it has no day with data in the month. */
export function monthText(
  station: MonthStation | undefined,
  month: Period,
  nowMs: number,
): string {
  const period = periodText(month, nowMs);
  if (!station) return `${period}: sem dados.`;

  const total = daysIn(month);
  const verdict = verdictOf(station, month);
  // Missing days can't undo "passed".
  if (!hasEnoughDays(station.days, total) && verdict !== "passed")
    return `${period}: só há dados de ${station.days} de ${total} dias.`;
  return [
    `${period}: ${mmText(station.mm)}, com dados de ${station.days} de ${total} ${total === 1 ? "dia" : "dias"}.`,
    station.usual !== null &&
      `Usual para o mês${isOver(month) ? "" : " inteiro"}: ${mmText(Math.round(station.usual))}.`,
    station.suspect ? SUSPECT : verdict && VERDICTS[verdict],
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * One line for all the stations shown, when none has enough of this month's
 * days: the same sentence at each would say no more. Null when one has.
 */
export function monthLine(
  stations: (MonthStation | undefined)[],
  month: Period,
  nowMs: number,
): string | null {
  if (isOver(month)) return null;
  const total = daysIn(month);
  const most = Math.max(0, ...stations.map((s) => s?.days ?? 0));
  if (hasEnoughDays(most, total)) return null;
  return most > 0
    ? `${periodText(month, nowMs)}: há dados de no máximo ${most} de ${total} dias.`
    : monthText(undefined, month, nowMs);
}
