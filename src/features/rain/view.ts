import type { NowResponse, Station } from "./schemas";
import { DAILY_GAP, type RainWindow } from "./windows";

/** "silent" has no data; "dry" reported zero. They must never look alike. */
export type Band = "silent" | "dry" | 1 | 2 | 3 | 4 | 5;

/** Millimetres where bands 2 to 5 start; band 1 is anything above zero. */
export const BAND_STEPS: Record<
  RainWindow,
  readonly [number, number, number, number]
> = {
  1: [5, 10, 25, 50],
  6: [10, 20, 40, 80],
  24: [10, 25, 50, 100],
};

const STALE_AFTER_MS = 45 * 60_000;

export function rainOf(s: Station, w: RainWindow): number | null {
  return w === 1 ? s.h1 : w === 6 ? s.h6 : s.h24;
}

/** Stations that can say something about the window, silent ones included. */
export function visibleStations(all: Station[], w: RainWindow): Station[] {
  return w === 24 ? all : all.filter((s) => s.gap < DAILY_GAP);
}

export function bandOf(mm: number | null, w: RainWindow): Band {
  if (mm === null) return "silent";
  if (mm <= 0) return "dry";
  const passed = BAND_STEPS[w].filter((step) => mm >= step).length;
  return (passed + 1) as Band;
}

export function wettest(
  all: Station[],
  w: RainWindow,
  limit: number,
): Station[] {
  return all
    .filter((s) => (rainOf(s, w) ?? 0) > 0)
    .sort((a, b) => (rainOf(b, w) ?? 0) - (rainOf(a, w) ?? 0))
    .slice(0, limit);
}

type Point = { lat: number; lon: number };

/** Great-circle distance (haversine). */
export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * The distance to the nearest point of a line, longitude first; infinite
 * without points.
 */
export function kmToLine(
  at: { lat: number; lon: number },
  line: readonly (readonly [number, number])[],
): number {
  // Degrees of longitude are shorter: scaled, the plane is flat enough here.
  const scale = Math.cos((at.lat * Math.PI) / 180);
  let km = Number.POSITIVE_INFINITY;
  line.forEach(([lon, lat], i) => {
    const [lon0, lat0] = line[i - 1] ?? [lon, lat];
    const [dx, dy] = [(lon - lon0) * scale, lat - lat0];
    const along =
      ((at.lon - lon0) * scale * dx + (at.lat - lat0) * dy) /
      (dx * dx + dy * dy || 1);
    const t = Math.min(1, Math.max(0, along));
    const point = {
      lon: lon0 + t * (lon - lon0),
      lat: lat0 + t * (lat - lat0),
    };
    km = Math.min(km, distanceKm(at, point));
  });
  return km;
}

export function nearest(
  all: Station[],
  at: Point,
  limit: number,
): { station: Station; km: number }[] {
  return all
    .map((station) => ({ station, km: distanceKm(at, station) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

/** Whether the snapshot is over 45 minutes old, or missing. */
export function isStale(snapshotAt: string | null, nowMs: number): boolean {
  return !snapshotAt || nowMs - Date.parse(snapshotAt) > STALE_AFTER_MS;
}

/** Whether the last refresh, or the last collection of rain, failed. */
export const isFailing = (
  { sources }: Pick<NowResponse, "sources">,
  refreshFailed: boolean,
) => refreshFailed || sources.some((s) => s.failing);

/**
 * What to say right beside rain values when they may be old. `spoken` has no
 * age: a live region would read it aloud again every minute.
 */
export function rainNote(
  data: Pick<NowResponse, "snapshotAt" | "sources">,
  refreshFailed: boolean,
  nowMs: number,
): { text: string; spoken: string } | null {
  if (!data.snapshotAt) return null;
  const ago = formatAgo(data.snapshotAt, nowMs);
  if (isStale(data.snapshotAt, nowMs))
    return {
      text: `Chuva desatualizada: última coleta ${ago}.`,
      spoken: "Chuva desatualizada.",
    };
  return isFailing(data, refreshFailed)
    ? {
        text: `A última atualização falhou. Chuva de ${ago}.`,
        spoken: "A última atualização da chuva falhou.",
      }
    : null;
}

/** "agora", "há 12 min", "há 2 h", "há 3 dias". */
export function formatAgo(iso: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z]/gi, "")
    .toLowerCase();

/** "Osasco (Córrego Bussocaba)" in Osasco is just "Córrego Bussocaba". */
export function shortName(name: string, city: string): string {
  const [, prefix, inner] = /^([^(]+)\((.+)\)$/.exec(name) ?? [];
  return prefix && inner && plain(prefix) === plain(city) ? inner : name;
}
