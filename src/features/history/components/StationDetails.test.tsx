import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StationDetails } from "./StationDetails";

const render = (gap: number) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider>
        <StationDetails
          station={{
            id: "1",
            name: "Mooca",
            owner: "SAISP",
            city: "São Paulo",
            lat: -23.5,
            lon: -46.6,
            gap,
            lastAt: "2026-12-23T20:50:00.000Z",
            h1: null,
            h6: null,
            h24: 3,
          }}
        />
      </MantineProvider>
    </QueryClientProvider>,
  );

describe("StationDetails", () => {
  it("explains a station that reports once a day", () => {
    expect(render(1440)).toContain("Esta estação envia uma leitura por dia.");
  });

  it("loads the hours of any other", () => {
    expect(render(10)).toContain("Carregando histórico");
  });
});
