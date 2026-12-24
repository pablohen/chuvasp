import type { Flood } from "~/features/rain/schemas";
import { DAY_MS, dayOf } from "./days";

/**
 * CGE never closes some floods, so without an end "ativo" counts for 24 hours
 * only. After that, nobody knows when it ended.
 */
export function floodPhase(
  f: Flood,
  nowMs: number,
): "active" | "ended" | "unknown" {
  if (f.endsAt)
    return f.open && Date.parse(f.endsAt) > nowMs ? "active" : "ended";
  return f.open && nowMs - Date.parse(f.startsAt) < DAY_MS
    ? "active"
    : "unknown";
}

/**
 * Whether the map and its panel show a flood: today's always, and yesterday's
 * while CGE leaves it open. After 24 hours it isn't active, but leaving it out
 * would look as if it were over.
 */
export function isShown(f: Flood, nowMs: number): boolean {
  if (f.day === dayOf(nowMs)) return true;
  // Or tomorrow's, when the browser's clock is behind.
  return (
    f.day >= dayOf(nowMs - DAY_MS) && f.open && floodPhase(f, nowMs) !== "ended"
  );
}
