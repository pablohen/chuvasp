import { useInterval } from "@mantine/hooks";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { FloodDay } from "~/features/floods/components/FloodDay";
import { dayText, isHistoryDay } from "~/features/floods/history-text";
import { dayOf } from "~/features/floods/text";
import { useFloodDay } from "~/features/floods/use-flood-history";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

/** One day's floods. A day outside the history is not found. */
export const Route = createFileRoute("/floods/$day")({
  beforeLoad: ({ params: { day } }) => {
    if (!isHistoryDay(day, Date.now())) throw notFound();
  },
  head: ({ params: { day } }) => {
    // It also runs for the days that aren't found.
    if (!isHistoryDay(day, Date.now())) return {};
    const date = dayText(day, "long");
    return pageHead(
      `Alagamentos em ${date}`,
      `Ruas da cidade de São Paulo com alagamentos registrados pelo CGE em ${date}, em mapa e lista.`,
    );
  },
  component: DayPage,
});

function DayPage() {
  const { day } = Route.useParams();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useInterval(() => setNowMs(Date.now()), 30_000, { autoInvoke: true });
  const { data, error, retry } = useFloodDay(day, day === dayOf(nowMs));
  return (
    <ContentPage size="xl">
      <FloodDay
        day={day}
        data={data}
        error={error}
        onRetry={retry}
        nowMs={nowMs}
      />
    </ContentPage>
  );
}
