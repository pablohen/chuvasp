import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { moreText } from "../text";

const SHOWN = 10;
/** This many or fewer aren't folded away: it would save nothing. */
const TOO_FEW = 2;

/**
 * The first stations, and the rest behind a summary that opens without
 * JavaScript. `label` names the second part. The first `keep` always show, and
 * the summary counts the hidden ones that are `isSilent`.
 */
export function LongList<T>({
  items,
  keep = 0,
  isSilent,
  children,
}: {
  items: T[];
  keep?: number;
  isSilent?: (item: T) => boolean;
  children: (part: T[], label?: string) => ReactNode;
}) {
  const shown = Math.max(SHOWN, keep);
  if (items.length <= shown + TOO_FEW) return children(items);
  const rest = items.slice(shown);
  return (
    <>
      {children(items.slice(0, shown))}
      <details>
        <Text
          component="summary"
          size="sm"
          py={6}
          style={{ cursor: "pointer" }}
        >
          {moreText(rest.length, isSilent && rest.filter(isSilent).length)}
        </Text>
        {children(rest, "Outras estações")}
      </details>
    </>
  );
}
