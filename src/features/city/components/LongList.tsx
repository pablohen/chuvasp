import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { moreText } from "../text";

const SHOWN = 10;
/** Up to this many show whole: folding away one or two saves nothing. */
const MAX_WHOLE = 12;

/**
 * The first stations, and the rest behind a summary that opens without
 * JavaScript. `label` names the second part.
 */
export function LongList<T>({
  items,
  children,
}: {
  items: T[];
  children: (part: T[], label?: string) => ReactNode;
}) {
  if (items.length <= MAX_WHOLE) return children(items);
  const rest = items.slice(SHOWN);
  return (
    <>
      {children(items.slice(0, SHOWN))}
      <details>
        <Text
          component="summary"
          size="sm"
          py={6}
          style={{ cursor: "pointer" }}
        >
          {moreText(rest.length)}
        </Text>
        {children(rest, "Outras estações")}
      </details>
    </>
  );
}
