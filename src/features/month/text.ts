import { DAY_MS, dayOf } from "../floods/days";
import type { RainMonth } from "../city/schemas";

type MonthStation = RainMonth["stations"][number];
type Period = Omit<RainMonth, "stations">;

export type Verdict = "passed" | "above" | "below" | "near" | null;

/** A difference counts only when it is over both of these. */
const MARGIN_SHARE = 0.25;
const MARGIN_MM = 20;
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

const MM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const MONTH = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "UTC",
});

const isOver = ({ elapsed, length }: Period) => elapsed >= length;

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

/** `station` is undefined when it has no day with data in the month. */
export function monthText(
  station: MonthStation | undefined,
  month: Period,
  nowMs: number,
): string {
  const over = isOver(month);
  const name = MONTH.format(Date.parse(`${month.month}-01`));
  const lastDay = Number(month.until.slice(8));
  const until =
    month.until === dayOf(nowMs - DAY_MS) ? "ontem" : `dia ${lastDay}`;
  const period = `${name.charAt(0).toUpperCase()}${name.slice(1)}${over ? "" : ` até ${until}`}`;
  if (!station) return `${period}: sem dados.`;

  const total = over ? month.length : lastDay;
  const verdict = verdictOf(station, month);
  return [
    `${period}: ${MM.format(station.mm)} mm, com dados de ${station.days} de ${total} ${total === 1 ? "dia" : "dias"}.`,
    station.usual !== null &&
      `Usual para o mês${over ? "" : " inteiro"}: ${MM.format(Math.round(station.usual))} mm.`,
    station.suspect ? SUSPECT : verdict && VERDICTS[verdict],
  ]
    .filter(Boolean)
    .join(" ");
}
