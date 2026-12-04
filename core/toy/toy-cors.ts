/**
 * Whitelist CORS utilities for Bilibili Toy endpoints.
 * Pure module with no Next.js runtime dependencies.
 */

const ALLOWED_EXACT_ORIGINS = new Set([
  "https://www.bilibili.com",
  "https://m.bilibili.com",
]);

const LOCAL_DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * Returns true if the given Origin header is permitted to call Toy APIs.
 */
export function isAllowedToyOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  return LOCAL_DEV_ORIGIN_RE.test(origin);
}

/**
 * Builds CORS response headers for a given Origin header.
 * Returns Vary: Origin even when origin is omitted or disallowed.
 */
export function buildToyCorsHeaders(
  origin: string | null | undefined,
  extraHeaders: Record<string, string> = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: "Origin",
    ...extraHeaders,
  };
  if (origin && isAllowedToyOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}
