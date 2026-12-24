import { Skeleton, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";
import type { LevelStation, Station } from "~/features/rain/schemas";
import { shortName } from "~/features/rain/view";
import { DAILY_GAP } from "~/features/rain/windows";
import { useHistory } from "../use-history";
import { HistoryChart } from "./HistoryChart";

/** The open station's last 24 hours. */
export function StationDetails({
  station,
  children,
}: {
  station: Station | LevelStation;
  /** Between the name and the chart. */
  children?: ReactNode;
}) {
  const daily = station.gap >= DAILY_GAP;
  const { data, error } = useHistory(daily ? undefined : station.id);
  return (
    <Stack gap={6}>
      <Title order={2} size="h6">
        {shortName(station.name, station.city)}
      </Title>
      {children}
      {daily ? (
        <Text size="sm" c="dimmed">
          Esta estação envia uma leitura por dia.
        </Text>
      ) : data ? (
        // Keyed, so the hour under the pointer doesn't carry over.
        <HistoryChart key={station.id} history={data} daily={false} />
      ) : error ? (
        <Text size="sm">Não foi possível carregar o histórico agora.</Text>
      ) : (
        <Skeleton h={140} aria-label="Carregando histórico" />
      )}
    </Stack>
  );
}
