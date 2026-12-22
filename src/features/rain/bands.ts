import { BAND_STEPS, type Band } from "./view";
import type { RainWindow } from "./windows";

export type Scheme = "light" | "dark";

/**
 * Rain bands 1 to 5: one blue ramp per basemap, heavier rain further from the
 * background. Both pass the dataviz validator as ordinal ramps (on #f8f4f0
 * and #0c0c0c); re-validate any change.
 */
export const RAIN_COLORS: Record<
  Scheme,
  readonly [string, string, string, string, string]
> = {
  light: ["#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"],
  dark: ["#1757ac", "#2370cd", "#519ced", "#84b9f3", "#cce3fd"],
};
/** Dry is a small neutral dot, silent a hollow ring of the same grey. */
export const NEUTRAL: Record<Scheme, string> = {
  light: "#6b6b6b",
  dark: "#a3a3a3",
};
/** The ring around each dot, so neighbours stay apart. */
export const HALO: Record<Scheme, string> = {
  light: "#ffffff",
  dark: "#0c0c0c",
};

const range = (from: number, to?: number) =>
  to === undefined ? `${from} mm ou mais` : `${from} a ${to} mm`;

/** Legend rows for the window, lightest rain first. */
export function legend(w: RainWindow): { band: Band; label: string }[] {
  const [a, b, c, d] = BAND_STEPS[w];
  return [
    { band: 1, label: `até ${a} mm` },
    { band: 2, label: range(a, b) },
    { band: 3, label: range(b, c) },
    { band: 4, label: range(c, d) },
    { band: 5, label: range(d) },
    { band: "dry", label: "Sem chuva" },
    { band: "silent", label: "Sem dados" },
  ];
}
