import { Anchor, AppShell, Box, Container, Stack, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import classes from "./content-page.module.css";

/**
 * The shell of every page but the map. Every page starts at the same left edge,
 * the logo's; `maxWidth` limits only how far it goes.
 */
export function ContentPage({
  maxWidth,
  children,
}: {
  /** In px; the whole screen without it. */
  maxWidth?: number;
  children: ReactNode;
}) {
  return (
    <AppShell className={classes.page} header={{ height: 56 }} padding={0}>
      <AppHeader />
      <AppShell.Main>
        <Container fluid py="lg">
          <Box maw={maxWidth}>{children}</Box>
          <Stack component="footer" gap={4} mt="xl">
            <Anchor size="sm" renderRoot={(p) => <Link {...p} to="/" />}>
              Ver o mapa de agora
            </Anchor>
            <Anchor size="sm" renderRoot={(p) => <Link {...p} to="/cities" />}>
              Chuva por município
            </Anchor>
            <Text size="xs" c="dimmed">
              Este site não é um serviço de emergência. Defesa Civil: 199.
            </Text>
          </Stack>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
