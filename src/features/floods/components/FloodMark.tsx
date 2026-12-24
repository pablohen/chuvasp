import {
  FLOOD_CROSS,
  FLOOD_LINES,
  FLOOD_SHAPES,
  FLOOD_SQUARE,
  FLOOD_STROKE,
  type FloodIcon,
} from "../icons";

/** As wide as a street's mark, for a column of both. */
export const MARK_WIDTH = 24;

/** Per line width: two whole passable dashes fit, or they read as dash-dot. */
const DASH_UNIT = 2.56;

/** A street's line, as on the map. */
function LineMark({ icon }: { icon: FloodIcon }) {
  const { dash, width, round } = FLOOD_LINES[icon];
  return (
    <svg
      width={MARK_WIDTH}
      height={16}
      viewBox="0 0 24 16"
      style={{ flexShrink: 0 }}
      stroke="var(--flood)"
      fill="none"
      aria-hidden
    >
      <path
        d="M2 8H23"
        strokeWidth={width}
        strokeDasharray={dash.map((d) => d * DASH_UNIT).join(" ")}
        strokeLinecap={round ? "round" : "butt"}
      />
      {icon === "impassable" && (
        <g transform="translate(4 0) scale(0.667)">
          <path
            d={FLOOD_CROSS}
            stroke="var(--mantine-color-body)"
            strokeWidth={8}
          />
          <path d={FLOOD_CROSS} strokeWidth={3.5} />
        </g>
      )}
    </svg>
  );
}

/** The map's mark for a flood: a square, or a street's line. */
export function FloodMark({
  icon,
  street = false,
}: {
  icon: FloodIcon;
  street?: boolean;
}) {
  if (street) return <LineMark icon={icon} />;
  const { full, inside } = FLOOD_SHAPES[icon];
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      style={{ flexShrink: 0 }}
      stroke="var(--flood)"
      strokeWidth={FLOOD_STROKE}
      fill="none"
      aria-hidden
    >
      <path d={FLOOD_SQUARE} fill={full ? "var(--flood)" : "none"} />
      {inside && (
        <path
          d={inside}
          stroke={full ? "var(--mantine-color-body)" : undefined}
          strokeWidth={full ? undefined : 3}
        />
      )}
    </svg>
  );
}
