import { z } from "zod";

/** The history's days, for the server and the browser alike. */

/** The first day CGE's history is read from. */
export const FIRST_DAY = "2025-01-01";
export const HOUR_MS = 3600_000;
export const DAY_MS = 24 * HOUR_MS;

/** The day in Brasília, UTC−3 all year since 2019. */
export const dayOf = (at: Date | number) =>
  new Date(Number(at) - 3 * HOUR_MS).toISOString().slice(0, 10);

/** Whether `day` is a real date from `FIRST_DAY` to today. */
export const isHistoryDay = (day: string, now: Date | number) =>
  z.iso.date().safeParse(day).success && day >= FIRST_DAY && day <= dayOf(now);

/** Today and yesterday: the collection may still change their floods. */
export const isUnsettled = (day: string, now: Date | number) =>
  day >= dayOf(Number(now) - DAY_MS);

/** Whether a day was last read before it was over. */
export const readEarly = (day: string, readAt: string) =>
  dayOf(Date.parse(readAt)) <= day;
