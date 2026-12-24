import {
  Anchor,
  Box,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { FloodHistoryResponse } from "../history-schemas";
import {
  byMonth,
  coverageText,
  daysText,
  dayText,
  floodsText,
  NOT_LISTED,
  timesText,
} from "../history-text";
import { COVERAGE } from "../text";
import { LoadState } from "./LoadState";

function Days({ days, coverage }: FloodHistoryResponse) {
  return (
    <Stack component="section" gap="xs" aria-labelledby="days">
      <Title order={2} size="h4" id="days">
        Dias com alagamentos
      </Title>
      {coverage.read < coverage.total && (
        <Text size="sm">
          Os dias ainda não lidos não aparecem aqui: não se sabe se houve
          alagamentos neles.
        </Text>
      )}
      {days.length === 0 && coverage.read > 0 && (
        <Text size="sm">
          Nenhum alagamento registrado pelo CGE nos dias lidos.
        </Text>
      )}
      {byMonth(days).map(({ month, title, floods, days: listed }, i) => (
        <details key={month} open={i === 0}>
          <Box component="summary" py={6} style={{ cursor: "pointer" }}>
            <Title order={3} size="h6" display="inline">
              {title}
            </Title>{" "}
            <Text span size="sm" c="dimmed">
              {daysText(listed.length)}, {floodsText(floods)}
            </Text>
          </Box>
          <Stack component="ul" gap={0} m={0} pl="md" aria-label={title}>
            {listed.map(({ day, count }) => (
              <li key={day} style={{ listStyle: "none" }}>
                <Anchor
                  size="sm"
                  py={6}
                  display="inline-block"
                  renderRoot={(props) => (
                    <Link {...props} to="/floods/$day" params={{ day }} />
                  )}
                >
                  {dayText(day)}: {floodsText(count)}
                </Anchor>
              </li>
            ))}
          </Stack>
        </details>
      ))}
    </Stack>
  );
}

function Ranking({ streets }: FloodHistoryResponse) {
  return (
    <Stack component="section" gap="xs" aria-labelledby="streets">
      <Title order={2} size="h4" id="streets">
        Ruas com mais registros
      </Title>
      <Text size="sm">
        {NOT_LISTED} Só contam os dias já lidos, e as ruas com alagamentos em
        mais dias vêm primeiro.
      </Text>
      {streets.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nenhuma rua com registros nos dias lidos.
        </Text>
      ) : (
        <Stack component="ol" gap="xs" m={0} p={0}>
          {streets.map((s, i) => (
            <Group
              component="li"
              key={`${s.street}|${s.district}`}
              gap="xs"
              wrap="nowrap"
              align="flex-start"
            >
              <Text size="sm" c="dimmed" w={24} ta="right" aria-hidden>
                {i + 1}.
              </Text>
              <div style={{ minWidth: 0 }}>
                <Text size="sm" fw={600}>
                  {s.street}
                </Text>
                <Text size="xs" c="dimmed">
                  {s.district}
                </Text>
                <Text size="xs">{timesText(s)}</Text>
              </div>
            </Group>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

/** /floods: what was read, the days with floods and the ranking. */
export function FloodHistory({
  data,
  error,
  onRetry,
}: {
  data: FloodHistoryResponse | undefined;
  error: Error | null;
  onRetry: () => void;
}) {
  return (
    <Stack gap="xl">
      <Stack gap="xs">
        <Title order={1} size="h2">
          Histórico de alagamentos
        </Title>
        <Text>Ruas alagadas em São Paulo, segundo o CGE. {COVERAGE}</Text>
        {data && (
          <>
            <Text fw={600}>{coverageText(data.coverage)}</Text>
            <Anchor
              size="sm"
              renderRoot={(props) => (
                <Link
                  {...props}
                  to="/floods/$day"
                  params={{ day: data.coverage.to }}
                />
              )}
            >
              Ver os alagamentos de {dayText(data.coverage.to)}
            </Anchor>
          </>
        )}
      </Stack>
      {data ? (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl">
          <Days {...data} />
          <Ranking {...data} />
        </SimpleGrid>
      ) : (
        <>
          <LoadState error={error} onRetry={onRetry} />
          <Text size="sm">{NOT_LISTED}</Text>
        </>
      )}
    </Stack>
  );
}
