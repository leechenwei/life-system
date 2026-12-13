import { timingSafeEqual } from "node:crypto";

// Bearer-token check for machine endpoints (api/snapshot). Fails closed when the token is unset or short.
export function authorized(header: string | null, token: string | undefined): boolean {
  if (!token || token.length < 32 || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(`Bearer ${token}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
