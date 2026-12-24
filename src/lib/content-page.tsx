import {
  Anchor,
  AppShell,
  Container,
  type ContainerProps,
  Stack,
  Text,
} from "@mantine/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import classes from "./content-page.module.css";

/** The shell of every page but the map. */
export function ContentPage({
  size = "md",
  children,
}: {
  size?: ContainerProps["size"];
  children: ReactNode;
}) {
  return (
    <AppShell className={classes.page} header={{ height: 56 }} padding={0}>
      <AppHeader />
      <AppShell.Main>
        <Container size={size} py="lg">
          {children}
          <Stack component="footer" gap={4} mt="xl">
            <Anchor size="sm" renderRoot={(p) => <Link {...p} to="/" />}>
              Ver o mapa de agora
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
