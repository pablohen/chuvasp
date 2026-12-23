import type {
  LevelStation,
  SourceStatus,
  Trend,
} from "~/features/rain/schemas";
import { formatAgo, isStale } from "~/features/rain/view";

export const TREND_LABEL: Record<Trend | "none", string> = {
  rising: "Subindo",
  steady: "Estável",
  falling: "Baixando",
  none: "Sem tendência",
};

const NUMBER = new Intl.NumberFormat("pt-BR", { useGrouping: "always" });

/** "Subindo (+68 cm em relação às 2 horas anteriores)". */
export function trendText({
  trend,
  changeCm,
}: Pick<LevelStation, "trend" | "changeCm">): string {
  const label = TREND_LABEL[trend ?? "none"];
  if (!changeCm || trend === null || trend === "steady") return label;
  const sign = changeCm > 0 ? "+" : "−";
  return `${label} (${sign}${NUMBER.format(Math.abs(changeCm))} cm em relação às 2 horas anteriores)`;
}

/** Said wherever a trend shows: it must not pass for an all-clear. */
export const NO_RISK_JUDGEMENT =
  "O ChuvaSP não avalia o risco de transbordamento.";

/** Why the trends can't be trusted right now, if so. */
export function levelsProblem(
  { failing, lastSuccessAt }: SourceStatus,
  nowMs: number,
): string | null {
  if (!lastSuccessAt) return "Não foi possível consultar os níveis agora.";
  return failing || isStale(lastSuccessAt, nowMs)
    ? `Níveis desatualizados: última consulta ${formatAgo(lastSuccessAt, nowMs)}.`
    : null;
}
