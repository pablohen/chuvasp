import type { Trend } from "~/features/rain/schemas";

export type LevelIcon = Trend | "none";
export const levelIconOf = (trend: Trend | null): LevelIcon => trend ?? "none";

/** Each trend's outline in a 24-unit square, unlike the round rain dots. */
export const ICON_POINTS: Record<LevelIcon, [number, number][]> = {
  rising: [
    [12, 3],
    [21, 20],
    [3, 20],
  ],
  falling: [
    [3, 4],
    [21, 4],
    [12, 21],
  ],
  steady: [
    [3, 8.5],
    [21, 8.5],
    [21, 15.5],
    [3, 15.5],
  ],
  none: [
    [12, 4],
    [20, 12],
    [12, 20],
    [4, 12],
  ],
};

const SIZE = 48;

/** The icon at twice its size, for the map. "none" is hollow: no data. */
export function drawLevelIcon(
  icon: LevelIcon,
  color: string,
  halo: string,
): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new ImageData(SIZE, SIZE);
  ctx.scale(SIZE / 24, SIZE / 24);
  ctx.lineJoin = "round";
  const outline = new Path2D(
    `M${ICON_POINTS[icon].map((p) => p.join(" ")).join("L")}Z`,
  );
  ctx.strokeStyle = halo;
  ctx.lineWidth = icon === "none" ? 5 : 3;
  ctx.stroke(outline);
  if (icon === "none") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke(outline);
  } else {
    ctx.fillStyle = color;
    ctx.fill(outline);
  }
  return ctx.getImageData(0, 0, SIZE, SIZE);
}
