import { Button, Stack, Text, VisuallyHidden } from "@mantine/core";
import { CrosshairIcon } from "@phosphor-icons/react";
import { useState } from "react";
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
}: {
  result: NearMeResult | null;
  onPosition: (position: Position) => void;
  valueOf: (station: Station) => string;
  selected: string | undefined;
  onSelect: (id: string) => void;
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
  const closest = result?.kind === "ok" ? result.stations[0] : undefined;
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
          </VisuallyHidden>
        )}
      </div>
      {result?.kind === "ok" && (
        <StationList
          label="Estações mais próximas"
          rows={result.stations.map(({ station, km }) => ({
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
