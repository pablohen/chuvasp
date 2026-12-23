import {
  Box,
  Group,
  Paper,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import type { HistoryResponse } from "~/features/rain/schemas";
import {
  HEIGHT,
  hourAt,
  hourRange,
  hourTicks,
  levelShape,
  PLOT,
  plotLeft,
  plotRight,
  rainBars,
  rainMax,
  rainY,
  valueText,
  WIDTH,
  xOf,
} from "../chart";

const LEVEL_LINE = "var(--level-line, var(--mantine-primary-color-filled))";
const GRID = "var(--mantine-color-default-border)";
const SURFACE = "var(--mantine-color-body)";
const LABEL = { fontSize: 10, fill: "var(--mantine-color-dimmed)" };

const TITLES = {
  rain: "Chuva por hora em 24 h (mm)",
  level: "Variação do nível em 24 h",
};

function RainMarks({
  points,
  active,
}: {
  points: HistoryResponse["points"];
  active: number | null;
}) {
  return rainBars(points).map(({ index, path }) => (
    <path
      key={index}
      d={path}
      fill="var(--rain-3)"
      opacity={active === null || active === index ? 1 : 0.5}
    />
  ));
}

function RainAxis({ max }: { max: number }) {
  return [0, max / 2, max].map((mm) => (
    <g key={mm}>
      <line
        x1={plotLeft("rain")}
        x2={plotRight}
        y1={rainY(mm, max)}
        y2={rainY(mm, max)}
        stroke={GRID}
      />
      <text
        x={plotLeft("rain") - 6}
        y={rainY(mm, max)}
        dy="0.35em"
        textAnchor="end"
        {...LABEL}
      >
        {mm.toLocaleString("pt-BR")}
      </text>
    </g>
  ));
}

function LevelMarks({
  points,
  active,
}: {
  points: HistoryResponse["points"];
  active: number | null;
}) {
  const { lines, lone, last, ys } = levelShape(points);
  const activeY = active === null ? null : (ys[active] ?? null);
  const dots = new Map([...lone, ...(last ? [last] : [])].map((d) => [d.x, d]));
  if (active !== null && activeY !== null)
    dots.set(xOf("level", active), {
      index: active,
      x: xOf("level", active),
      y: activeY,
    });
  return (
    <>
      {lines.map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={LEVEL_LINE}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {[...dots.values()].map(({ index, x, y }) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={5}
          fill={LEVEL_LINE}
          stroke={SURFACE}
          strokeWidth={2}
        />
      ))}
    </>
  );
}

/** An hour without data: the map's hollow mark for silent stations. */
function GapMark({ x, y }: { x: number; y: number }) {
  return (
    <circle
      cx={x}
      cy={y}
      r={2.75}
      fill={SURFACE}
      stroke="var(--rain-neutral)"
      strokeWidth={1.5}
    />
  );
}

function Plot({ history }: { history: HistoryResponse }) {
  const { kind, points } = history;
  const [active, setActive] = useState<number | null>(null);
  const last = points.length - 1;

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(hourAt(kind, ((e.clientX - box.left) / box.width) * WIDTH));
  };
  const press = (e: KeyboardEvent) => {
    const from = active ?? last;
    const to = {
      ArrowLeft: Math.max(0, from - 1),
      ArrowDown: Math.max(0, from - 1),
      ArrowRight: Math.min(last, from + 1),
      ArrowUp: Math.min(last, from + 1),
      Home: 0,
      End: last,
    }[e.key];
    if (to !== undefined) {
      // The page must not scroll too.
      e.preventDefault();
      setActive(to);
    } else if (e.key === "Escape" && active !== null) {
      e.stopPropagation();
      setActive(null);
    }
  };

  const activePoint = active === null ? undefined : points[active];
  const share = active === null ? 0 : (xOf(kind, active) / WIDTH) * 100;
  return (
    <Box
      pos="relative"
      // One tab stop; the arrow keys walk through the hours.
      role="slider"
      tabIndex={0}
      aria-label={`${TITLES[kind]}: hora`}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={active ?? last}
      aria-valuetext={`${hourRange(points[active ?? last]?.at ?? "")}: ${valueText(history, active ?? last)}`}
      onFocus={() => setActive((i) => i ?? last)}
      onBlur={() => setActive(null)}
      onKeyDown={press}
      onPointerDown={point}
      onPointerMove={point}
      // A lifted finger leaves too, but its tooltip should stay.
      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      style={{ touchAction: "pan-y" }}
    >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        style={{ display: "block" }}
        aria-hidden
      >
        {kind === "rain" ? (
          <RainAxis max={rainMax(points)} />
        ) : (
          <line
            x1={plotLeft(kind)}
            x2={plotRight}
            y1={PLOT.bottom}
            y2={PLOT.bottom}
            stroke={GRID}
          />
        )}
        {hourTicks(points).map(({ index, label }) => (
          <text
            key={index}
            x={xOf(kind, index)}
            y={HEIGHT - 6}
            textAnchor="middle"
            {...LABEL}
          >
            {label}
          </text>
        ))}
        {active !== null && (
          <line
            x1={xOf(kind, active)}
            x2={xOf(kind, active)}
            y1={PLOT.top}
            y2={PLOT.bottom}
            stroke="var(--mantine-color-dimmed)"
          />
        )}
        {kind === "rain" ? (
          <RainMarks points={points} active={active} />
        ) : (
          <LevelMarks points={points} active={active} />
        )}
        {points.map(
          (p, i) =>
            p.value === null && (
              <g key={p.at} data-gap="">
                <GapMark x={xOf(kind, i)} y={PLOT.bottom} />
              </g>
            ),
        )}
      </svg>
      {active !== null && activePoint && (
        <Paper
          withBorder
          shadow="sm"
          px={8}
          py={4}
          pos="absolute"
          bottom="100%"
          left={`${share}%`}
          aria-hidden
          style={{
            // Shifted by its own share of the width, it never leaves the chart.
            transform: `translateX(-${share}%)`,
            pointerEvents: "none",
            whiteSpace: "nowrap",
            zIndex: 1,
          }}
        >
          <Text size="xs" fw={600}>
            {valueText(history, active)}
          </Text>
          <Text size="xs" c="dimmed">
            {hourRange(activePoint.at)}
          </Text>
        </Paper>
      )}
    </Box>
  );
}

/** A station's last 24 hours: rain as bars, a river's level as a line. */
export function HistoryChart({
  history,
  daily,
}: {
  history: HistoryResponse;
  /** The station reports once a day, so it has no hours to show. */
  daily: boolean;
}) {
  const { kind, points } = history;
  if (daily)
    return (
      <Text size="sm" c="dimmed">
        Esta estação envia uma leitura por dia.
      </Text>
    );
  const gaps = points.filter((p) => p.value === null).length;
  return (
    <Stack gap={4} maw={420}>
      <Title order={3} size="h6">
        {TITLES[kind]}
      </Title>
      {gaps === points.length ? (
        <Text size="sm" c="dimmed">
          Sem dados nas últimas 24 horas.
        </Text>
      ) : (
        <>
          <Plot history={history} />
          {gaps > 0 && (
            <Group gap={6} wrap="nowrap">
              <svg width={8} height={8} aria-hidden>
                <GapMark x={4} y={4} />
              </svg>
              <Text size="xs" c="dimmed">
                Sem dados
              </Text>
            </Group>
          )}
          <VisuallyHidden>
            <table>
              <caption>{TITLES[kind]}</caption>
              <thead>
                <tr>
                  <th scope="col">Hora</th>
                  <th scope="col">{kind === "rain" ? "Chuva" : "Nível"}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr key={p.at}>
                    <th scope="row">{hourRange(p.at)}</th>
                    <td>{valueText(history, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </VisuallyHidden>
        </>
      )}
    </Stack>
  );
}
