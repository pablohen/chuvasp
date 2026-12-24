/**
 * The time by the server's clock, for data it made at `generatedAt` and that
 * arrived at `receivedMs`, by the browser's clock.
 */
export const serverTime = (
  generatedAt: string,
  receivedMs: number,
  browserMs: number,
): number => Date.parse(generatedAt) + Math.max(0, browserMs - receivedMs);
