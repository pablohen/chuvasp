/**
 * Moments in Brasília, never as numeric day/month: "23 de out., 14:05".
 */
const BRT = { timeZone: "America/Sao_Paulo" } as const;
const DAY = new Intl.DateTimeFormat("pt-BR", {
  ...BRT,
  day: "numeric",
  month: "short",
});
const CLOCK = new Intl.DateTimeFormat("pt-BR", { ...BRT, timeStyle: "short" });

export const shortMoment = (d: Date | number) =>
  `${DAY.format(d)}, ${CLOCK.format(d)}`;
