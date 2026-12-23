import {
  FLOOD_SHAPES,
  FLOOD_SQUARE,
  FLOOD_STROKE,
  type FloodIcon,
} from "../icons";

/** The map's mark for a flood; a street's is a dashed line. */
export function FloodMark({
  icon,
  street = false,
}: {
  icon: FloodIcon;
  street?: boolean;
}) {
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
      {street ? (
        <path
          d="M1 12H23"
          strokeWidth={5}
          strokeDasharray="6 2.5"
          opacity={icon === "ended" ? 0.6 : 1}
        />
      ) : (
        <>
          <path d={FLOOD_SQUARE} fill={full ? "var(--flood)" : "none"} />
          {inside && (
            <path
              d={inside}
              stroke={full ? "var(--mantine-color-body)" : undefined}
              strokeWidth={full ? undefined : 3}
            />
          )}
        </>
      )}
    </svg>
  );
}
