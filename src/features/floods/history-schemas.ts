import { z } from "zod";
import { FloodSchema } from "~/features/rain/schemas";

const count = z.number().int().nonnegative();

/** GET /api/floods. A flood CGE removed isn't counted anywhere. */
export const FloodHistoryResponseSchema = z.object({
  /** Only days with floods, newest first. */
  days: z.array(z.object({ day: z.iso.date(), count })),
  /** The streets with floods on the most days. */
  streets: z.array(
    z.object({
      street: z.string(),
      district: z.string(),
      days: count,
      floods: count,
    }),
  ),
  /** Of the days from `from` to `to`, both included, how many were read. */
  coverage: z.object({
    from: z.iso.date(),
    to: z.iso.date(),
    read: count,
    total: count,
  }),
});
export type FloodHistoryResponse = z.infer<typeof FloodHistoryResponseSchema>;

/** GET /api/floods/:day. */
export const FloodDayResponseSchema = z.object({
  day: z.iso.date(),
  /**
   * The server's time: the browser's clock may be wrong. Optional, since the
   * CDN may hold a response from before it.
   */
  generatedAt: z.iso.datetime().optional(),
  /** Null while the day hasn't been read: unknown, not free of floods. */
  readAt: z.iso.datetime().nullable(),
  items: z.array(FloodSchema),
  /** For today only: how many of yesterday's floods CGE hasn't closed. */
  openBefore: count.optional(),
});
export type FloodDayResponse = z.infer<typeof FloodDayResponseSchema>;
