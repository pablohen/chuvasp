import { Button, Stack, Text, Title, VisuallyHidden } from "@mantine/core";
import { CrosshairIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FloodRow } from "~/features/floods/components/FloodRow";
import { COVERAGE, unplacedText } from "~/features/floods/text";
import type { NearMeResult, Position } from "../near-me";
import type { Station } from "../schemas";
import { shortName } from "../view";
import { StationList } from "./StationList";

const KM = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Asks the browser for the position; it's used on this page only. */
export function NearMe({
  result,
  onPosition,
  valueOf,
  selected,
  onSelect,
  nowMs,
  floodTexts,
  selectedFlood,
  onSelectFlood,
}: {
  result: NearMeResult | null;
  onPosition: (position: Position) => void;
  valueOf: (station: Station) => string;
  selected: string | undefined;
  onSelect: (id: string) => void;
  nowMs: number;
  /** From `floodsProblem` and `noFloodsText`; undefined without floods. */
  floodTexts: { problem: string | null; none: string | null } | undefined;
  selectedFlood: string | undefined;
  onSelectFlood: (id: string | undefined) => void;
}) {
  const [locating, setLocating] = useState(false);
  const locate = () => {
    if (!navigator.geolocation) return onPosition({ errorCode: 2 });
    setLocating(true);
    const done = (position: Position) => {
      setLocating(false);
      onPosition(position);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ lat: coords.latitude, lon: coords.longitude }),
      (err) => done({ errorCode: err.code as 1 | 2 | 3 }),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };
  const near = result?.kind === "ok" ? result : undefined;
  const closest = near?.stations[0];
  const floods = near?.floods ?? [];
  const closestFlood = floods[0];
  const floodNote =
    floodTexts?.problem ?? (floods.length === 0 && floodTexts?.none);
  // Somewhere along a street: this is the least it can be.
  const floodDistance = ({ flood, km }: (typeof floods)[number]) =>
    `a ${KM.format(km)} km${flood.place.precision === "street" ? " ou mais" : ""}`;
  return (
    <Stack gap={6}>
      <Button
        variant="light"
        size="xs"
        leftSection={<CrosshairIcon size={16} aria-hidden />}
        onClick={locate}
        loading={locating}
      >
        Perto de mim
      </Button>
      <div aria-live="polite">
        {result?.kind === "message" && <Text size="sm">{result.text}</Text>}
        {/* Only the summary: the list changes with every refresh. */}
        {closest && (
          <VisuallyHidden>
            Estação mais próxima:{" "}
            {shortName(closest.station.name, closest.station.city)}, a{" "}
            {KM.format(closest.km)} km.
            {closestFlood &&
              ` Alagamento mais próximo: ${closestFlood.flood.street}, ${floodDistance(closestFlood)}.`}
            {floodNote && ` ${floodNote}`}
            {floodTexts && ` Alagamentos: ${COVERAGE}`}
          </VisuallyHidden>
        )}
      </div>
      {near && floodTexts && (
        <Stack gap={4}>
          <Title order={2} size="h6">
            Alagamentos mais próximos
          </Title>
          <Text size="xs" c="dimmed">
            {COVERAGE}
          </Text>
          {floodNote && (
            <Text size="xs" fw={600}>
              {floodNote}
            </Text>
          )}
          {floods.length > 0 && (
            <Stack
              component="ul"
              gap={0}
              m={0}
              p={0}
              aria-label="Alagamentos mais próximos"
            >
              {floods.map((row) => (
                <li key={row.flood.id} style={{ listStyle: "none" }}>
                  <FloodRow
                    flood={row.flood}
                    nowMs={nowMs}
                    selected={row.flood.id === selectedFlood}
                    onSelect={onSelectFlood}
                    distance={floodDistance(row)}
                  />
                </li>
              ))}
            </Stack>
          )}
          {(floods.length > 0 || near.unplaced > 0) && (
            <Text size="xs" c="dimmed">
              Fora desta lista: os encerrados
              {near.unplaced ? ` e ${unplacedText(near.unplaced)}` : ""}.
            </Text>
          )}
          <Title order={2} size="h6">
            Estações mais próximas
          </Title>
        </Stack>
      )}
      {near && (
        <StationList
          label="Estações mais próximas"
          rows={near.stations.map(({ station, km }) => ({
            station,
            value: valueOf(station),
            detail: `a ${KM.format(km)} km`,
          }))}
          selected={selected}
          onSelect={onSelect}
        />
      )}
    </Stack>
  );
}
