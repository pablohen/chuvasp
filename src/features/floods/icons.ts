import type { Flood } from "~/features/rain/schemas";
import { floodPhase } from "./active";

/** Drawing order, the least urgent first. */
export const FLOOD_ICONS = [
  "ended",
  "unknown",
  "passable",
  "impassable",
] as const;
export type FloodIcon = (typeof FLOOD_ICONS)[number];

export function floodIconOf(f: Flood, nowMs: number): FloodIcon {
  const phase = floodPhase(f, nowMs);
  if (phase !== "active") return phase;
  return f.passable ? "passable" : "impassable";
}

/**
 * Squares, unlike rain's dots and the level icons, in a 24-unit square: full
 * while active, with a cross if impassable. An outline has ended; with a dot
 * inside, nobody knows whether it has.
 */
export const FLOOD_SHAPES: Record<
  FloodIcon,
  { full: boolean; inside: string | null }
> = {
  impassable: { full: true, inside: "M8 8L16 16M16 8L8 16" },
  passable: { full: true, inside: null },
  unknown: { full: false, inside: "M10.5 12L13.5 12" },
  ended: { full: false, inside: null },
};
export const FLOOD_SQUARE = "M4 4L20 4L20 20L4 20Z";
export const FLOOD_STROKE = 2.5;

const SIZE = 48;

/** The icon at twice its size, for the map. */
export function drawFloodIcon(
  icon: FloodIcon,
  color: string,
  halo: string,
): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new ImageData(SIZE, SIZE);
  ctx.scale(SIZE / 24, SIZE / 24);
  const { full, inside } = FLOOD_SHAPES[icon];
  const square = new Path2D(FLOOD_SQUARE);
  // The halo's colour also fills the outlined ones, over whatever is below.
  ctx.fillStyle = full ? color : halo;
  ctx.strokeStyle = halo;
  ctx.lineWidth = FLOOD_STROKE + 3;
  ctx.stroke(square);
  ctx.fill(square);
  ctx.strokeStyle = color;
  ctx.lineWidth = FLOOD_STROKE;
  ctx.stroke(square);
  if (inside) {
    ctx.strokeStyle = full ? halo : color;
    ctx.lineWidth = full ? FLOOD_STROKE : 3;
    ctx.stroke(new Path2D(inside));
  }
  return ctx.getImageData(0, 0, SIZE, SIZE);
}
