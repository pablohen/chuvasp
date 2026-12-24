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

/**
 * A street's line, never whole: it only says "somewhere here". Dashes are in
 * line widths. Impassable lines also carry crosses.
 */
export const FLOOD_LINES: Record<
  FloodIcon,
  { dash: number[]; width: number; round: boolean }
> = {
  impassable: { dash: [1.5, 0.8], width: 4, round: false },
  passable: { dash: [3.5, 1.2], width: 4, round: false },
  unknown: { dash: [3, 1.2, 0.8, 1.2], width: 3, round: false },
  ended: { dash: [0, 3], width: 3, round: true },
};
export const FLOOD_CROSS = "M7 7L17 17M17 7L7 17";

const SIZE = 48;

/** A drawing in the 24-unit square at twice its size, for the map. */
function drawImage(draw: (ctx: CanvasRenderingContext2D) => void): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new ImageData(SIZE, SIZE);
  ctx.scale(SIZE / 24, SIZE / 24);
  draw(ctx);
  return ctx.getImageData(0, 0, SIZE, SIZE);
}

/** The cross on an impassable street's line. */
export const drawFloodCross = (color: string, halo: string) =>
  drawImage((ctx) => {
    const cross = new Path2D(FLOOD_CROSS);
    for (const [style, width] of [
      [halo, 8],
      [color, 3.5],
    ] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke(cross);
    }
  });

export const drawFloodIcon = (icon: FloodIcon, color: string, halo: string) =>
  drawImage((ctx) => {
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
  });
