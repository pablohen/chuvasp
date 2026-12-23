import type { Trend } from "~/features/rain/schemas";

/** A window's average level and how many readings it holds. */
export type Window = { value: number; qtd: number };

const CHANGE_CM = 10;
/** A larger jump is a broken sensor, not a river. */
const MAX_CHANGE_CM = 1000;

/**
 * The last hour's average against that of the two hours before, which SIBH
 * doesn't give: it is what remains of the 3-hour window without the last hour.
 */
export function levelTrend(
  h1: Window | undefined,
  h3: Window | undefined,
): { trend: Trend | null; deltaCm: number | null } {
  if (!h1 || !h3 || h3.qtd <= h1.qtd) return { trend: null, deltaCm: null };
  const previous = (h3.value * h3.qtd - h1.value * h1.qtd) / (h3.qtd - h1.qtd);
  // + 0 turns -0 into 0.
  const deltaCm = Math.round(h1.value - previous) + 0;
  if (Math.abs(deltaCm) > MAX_CHANGE_CM) return { trend: null, deltaCm: null };
  if (deltaCm >= CHANGE_CM) return { trend: "rising", deltaCm };
  if (deltaCm <= -CHANGE_CM) return { trend: "falling", deltaCm };
  return { trend: "steady", deltaCm };
}
