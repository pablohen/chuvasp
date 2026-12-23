import { METRO_CITIES } from "~/features/rain/metro";
import type { Warning } from "~/features/rain/schemas";

/** A warning as its source sent it. */
export type ParsedWarning = Omit<
  Warning,
  "startsAt" | "endsAt" | "firstSeenAt"
> & { startsAt: Date | null; endsAt: Date | null };

/** For comparing names without accents or case. */
export const plain = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** An unknown severity is 2, so that it's never played down to the mildest. */
export const severityOf = (
  label: string,
  scale: Record<string, Warning["severity"]>,
): Warning["severity"] => scale[plain(label)] ?? 2;

/** The metro municipalities among these IBGE codes, once each. */
export const metroOnly = (codes: string[]) =>
  [...new Set(codes)].filter((code) => METRO_CITIES.has(code));

/** "2026-12-23 09:00", with optional seconds, in Brasília (UTC-3). */
export function brasiliaTime(text: string): Date | null {
  const [, day, clock] =
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)$/.exec(text) ??
    [];
  const at = new Date(`${day}T${clock}-03:00`);
  return Number.isNaN(at.getTime()) ? null : at;
}
