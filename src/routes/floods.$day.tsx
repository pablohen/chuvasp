import { useInterval } from "@mantine/hooks";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { FloodDay } from "~/features/floods/components/FloodDay";
import { DAY_MS, isHistoryDay } from "~/features/floods/days";
import { dayText } from "~/features/floods/history-text";
import { useFloodDay } from "~/features/floods/use-flood-history";
import { ContentPage } from "~/lib/content-page";
import { NotFound } from "~/lib/not-found";
import { pageHead } from "~/lib/page-head";

/**
 * Whether to open the page. The browser's clock may be behind, so there the
 * API decides about one more day.
 */
const mayExist = (day: string) =>
  isHistoryDay(day, Date.now() + (typeof window === "undefined" ? 0 : DAY_MS));

/** One day's floods. A day outside the history is not found. */
export const Route = createFileRoute("/floods/$day")({
  beforeLoad: ({ params: { day } }) => {
    if (!mayExist(day)) throw notFound();
  },
  head: ({ params: { day } }) => {
    // It also runs for the days that aren't found.
    if (!mayExist(day)) return {};
    const date = dayText(day, "long");
    return pageHead(
      `Alagamentos em ${date}`,
      `Ruas da cidade de São Paulo com alagamentos registrados pelo CGE em ${date}, em mapa e lista.`,
      `/floods/${day}`,
    );
  },
  component: DayPage,
});

function DayPage() {
  const { day } = Route.useParams();
  const [browserMs, setBrowserMs] = useState(() => Date.now());
  useInterval(() => setBrowserMs(Date.now()), 30_000, { autoInvoke: true });
  const { data, error, missing, retry, nowMs } = useFloodDay(day, browserMs);
  // Thrown from here, `notFound()` would render outside the providers.
  if (missing) return <NotFound />;
  return (
    <ContentPage>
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
