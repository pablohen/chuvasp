import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (s: string) => createHash("sha256").update(s).digest();

/**
 * Whether the request carries `Authorization: Bearer <secret>`, which Vercel
 * sends to scheduled paths when CRON_SECRET is set. Without a secret nobody
 * gets in.
 */
export function isAuthorized(
  request: Request,
  secret: string | undefined,
): boolean {
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  return timingSafeEqual(sha256(given), sha256(`Bearer ${secret}`));
}
