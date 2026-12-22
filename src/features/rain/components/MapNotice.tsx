import { Alert } from "@mantine/core";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { Component, type ReactNode } from "react";

/** A message over the map, clear of the panel and the zoom buttons. */
export function MapNotice({ children }: { children: ReactNode }) {
  return (
    <Alert
      color="orange"
      variant="white"
      icon={<WarningCircleIcon />}
      role="status"
      pos="absolute"
      top={12}
      right={56}
      left={{ base: 12, sm: 372 }}
      style={{ zIndex: 1 }}
    >
      {children}
    </Alert>
  );
}

/** Keeps the panel usable when the map can't run (no WebGL, for one). */
export class MapBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <MapNotice>
        O mapa não funciona neste navegador. Os dados continuam no painel.
      </MapNotice>
    );
  }
}
