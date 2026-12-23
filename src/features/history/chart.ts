import type { HistoryResponse } from "~/features/rain/schemas";

type Kind = HistoryResponse["kind"];
type Points = HistoryResponse["points"];

/** The drawing's size, in SVG units: the panel's inner width in pixels. */
export const WIDTH = 308;
export const HEIGHT = 116;
/** The plot area's top and baseline; the hours go below. */
export const PLOT = { top: 8, bottom: 94 };

const HOURS = 24;
const HOUR_MS = 3600_000;
const plotHeight = PLOT.bottom - PLOT.top;

/** Rain has an axis with figures on the left; levels have none. */
export const plotLeft = (kind: Kind) => (kind === "rain" ? 28 : 8);
export const plotRight = WIDTH - 8;
const slotWidth = (kind: Kind) => (plotRight - plotLeft(kind)) / HOURS;

/** The middle of an hour's slot. */
export const xOf = (kind: Kind, index: number) =>
  plotLeft(kind) + (index + 0.5) * slotWidth(kind);

/** The hour whose slot is under, or nearest to, a horizontal position. */
export const hourAt = (kind: Kind, x: number) =>
  Math.min(
    HOURS - 1,
    Math.max(0, Math.floor((x - plotLeft(kind)) / slotWidth(kind))),
  );

const HOUR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "numeric",
  hourCycle: "h23",
});
const clockHour = (ms: number) => Number(HOUR.format(ms));

/** "14h às 15h", in São Paulo. */
export function hourRange(at: string): string {
  const start = Date.parse(at);
  return `${clockHour(start)}h às ${clockHour(start + HOUR_MS)}h`;
}

/** Labels for 0h, 6h, 12h and 18h. */
export const hourTicks = (points: Points) =>
  points.flatMap((p, index) => {
    const hour = clockHour(Date.parse(p.at));
    return hour % 6 === 0 ? [{ index, label: `${hour}h` }] : [];
  });

const known = (points: Points) =>
  points.flatMap((p) => (p.value === null ? [] : [p.value]));

/** The rain axis's top: round, and high enough for drizzle to look small. */
export function rainMax(points: Points): number {
  const max = Math.max(0, ...known(points));
  return [2, 5, 10, 20, 50, 100].find((step) => step >= max) ?? 200;
}

export const rainY = (mm: number, max: number) =>
  PLOT.bottom - (mm / max) * plotHeight;

/** A bar per hour with rain: square at the baseline, rounded on top. */
export function rainBars(points: Points) {
  const max = rainMax(points);
  const width = slotWidth("rain") - 2;
  return points.flatMap(({ value }, index) => {
    if (!value) return [];
    // Never so short that it passes for a dry hour.
    const height = Math.max(2, PLOT.bottom - rainY(value, max));
    const r = Math.min(4, height);
    const left = xOf("rain", index) - width / 2;
    const path =
      `M${left} ${PLOT.bottom}v${-(height - r)}q0 ${-r} ${r} ${-r}` +
      `h${width - 2 * r}q${r} 0 ${r} ${r}v${height - r}z`;
    return [{ index, height, path }];
  });
}

/** Smaller changes than this don't fill the plot, so noise looks flat. */
const MIN_LEVEL_SPAN = 20;

/** The level's line, broken at hours without data. */
export function levelShape(points: Points) {
  const values = known(points);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(high - low, MIN_LEVEL_SPAN);
  const top = (low + high + span) / 2;
  const ys = points.map(({ value }) =>
    value === null ? null : PLOT.top + ((top - value) / span) * plotHeight,
  );

  type Dot = { index: number; x: number; y: number };
  const runs: Dot[][] = [];
  ys.forEach((y, index) => {
    if (y === null) return;
    const dot = { index, x: xOf("level", index), y };
    const run = runs.at(-1);
    if (run?.at(-1)?.index === index - 1) run.push(dot);
    else runs.push([dot]);
  });
  return {
    ys,
    lines: runs
      .filter((run) => run.length > 1)
      .map((run) => `M${run.map((d) => `${d.x} ${d.y}`).join("L")}`),
    /** Hours with no neighbour to draw a line to. */
    lone: runs.flatMap((run) => (run.length === 1 ? run : [])),
    last: runs.at(-1)?.at(-1) ?? null,
  };
}

const MM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/**
 * An hour in words. Level stations have no confirmed unit, so theirs are only
 * compared with the first reading.
 */
export function valueText({ kind, points }: HistoryResponse, index: number) {
  const value = points[index]?.value ?? null;
  if (kind === "level") {
    if (value === null) return "Sem dados";
    if (index === points.findIndex((p) => p.value !== null))
      return "Primeira leitura";
    if (value === 0) return "Igual à primeira leitura";
    return `Mais ${value > 0 ? "alto" : "baixo"} que na primeira leitura`;
  }
  const text =
    value === null
      ? "Sem dados"
      : value === 0
        ? "Sem chuva"
        : `${MM.format(value)} mm`;
  // The last hour isn't over yet.
  return index === points.length - 1 ? `${text} até agora` : text;
}
