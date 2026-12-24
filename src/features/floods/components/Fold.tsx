import { Text } from "@mantine/core";
import { type ReactNode, useState } from "react";

/**
 * Rows behind a summary. The visitor opens and closes it; a chosen flood
 * inside only opens it, so letting go of one never hides it.
 */
export function Fold({
  summary,
  holds,
  children,
}: {
  summary: string;
  /** The chosen flood, if it is inside. */
  holds: string | undefined;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(holds !== undefined);
  const [held, setHeld] = useState(holds);
  if (held !== holds) {
    setHeld(holds);
    if (holds !== undefined) setOpen(true);
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <Text component="summary" size="sm" py={6} style={{ cursor: "pointer" }}>
        {summary}
      </Text>
      {children}
    </details>
  );
}
