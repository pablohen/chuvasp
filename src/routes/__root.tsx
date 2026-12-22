import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import {
  Anchor,
  Container,
  MantineProvider,
  mantineHtmlProps,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import mantineCss from "@mantine/core/styles.css?url";
import nprogressCss from "@mantine/nprogress/styles.css?url";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  ScriptOnce,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { createQueryClient } from "~/lib/query-client";
import { RouteProgress } from "~/lib/route-progress";
import appCss from "~/styles/app.css?url";
import { cssVariablesResolver, theme } from "~/theme";

/**
 * Same as Mantine's <ColorSchemeScript defaultColorScheme="auto" />, but via
 * ScriptOnce: React 19 warns when a hydrated component renders a <script>.
 */
const COLOR_SCHEME_SCRIPT = `try {
  var s = localStorage.getItem("mantine-color-scheme-value");
  var scheme = s === "light" || s === "dark" ? s : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-mantine-color-scheme", scheme);
} catch (e) {}`;

const TITLE = "ChuvaSP · Chuva na Grande São Paulo agora";
const DESCRIPTION =
  "Mapa da chuva na Grande São Paulo, com as medições das estações automáticas nas últimas horas.";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:site_name", content: "ChuvaSP" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "stylesheet", href: mantineCss },
      { rel: "stylesheet", href: nprogressCss },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <Container size="sm" py="xl">
      {/* React hoists this into <head>, over the home page's title. */}
      <title>Página não encontrada · ChuvaSP</title>
      <Stack align="center" gap="xs">
        <Title order={1} size="h2">
          Página não encontrada
        </Title>
        <Text c="dimmed" ta="center">
          O endereço pode estar errado.
        </Text>
        <Anchor renderRoot={(props) => <Link {...props} to="/" />}>
          Voltar ao mapa
        </Anchor>
      </Stack>
    </Container>
  );
}

function RootComponent() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RootDocument>
        <Outlet />
      </RootDocument>
    </QueryClientProvider>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" {...mantineHtmlProps}>
      <head>
        <ScriptOnce>{COLOR_SCHEME_SCRIPT}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        <MantineProvider
          theme={theme}
          cssVariablesResolver={cssVariablesResolver}
          defaultColorScheme="auto"
        >
          <RouteProgress />
          {children}
        </MantineProvider>
        <Scripts />
      </body>
    </html>
  );
}
