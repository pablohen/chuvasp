import type { Flood } from "~/features/rain/schemas";

const ACTIVE_MS = 24 * 3600_000;

/**
 * CGE never closes some floods, so "ativo" counts for 24 hours only. After
 * that, nobody knows when it ended.
 */
export function floodPhase(
  f: Flood,
  nowMs: number,
): "active" | "ended" | "unknown" {
  if (f.endsAt) return "ended";
  return f.open && nowMs - Date.parse(f.startsAt) < ACTIVE_MS
    ? "active"
    : "unknown";
}
