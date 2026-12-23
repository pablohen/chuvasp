import type { Warning } from "~/features/rain/schemas";

export function warningPhase(
  w: Warning,
  nowMs: number,
): "active" | "upcoming" | "ended" {
  if (w.endsAt && Date.parse(w.endsAt) <= nowMs) return "ended";
  if (w.startsAt && Date.parse(w.startsAt) > nowMs) return "upcoming";
  return "active";
}

const startMs = (w: Warning) => Date.parse(w.startsAt ?? w.firstSeenAt);

/** Active first, then the most severe, then the earliest; ended ones go. */
export function sortWarnings(items: Warning[], nowMs: number): Warning[] {
  const upcoming = (w: Warning) => Number(warningPhase(w, nowMs) !== "active");
  return items
    .filter((w) => warningPhase(w, nowMs) !== "ended")
    .sort(
      (a, b) =>
        upcoming(a) - upcoming(b) ||
        b.severity - a.severity ||
        startMs(a) - startMs(b),
    );
}
