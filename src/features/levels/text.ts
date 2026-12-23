import type { LevelStation, Trend } from "~/features/rain/schemas";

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
