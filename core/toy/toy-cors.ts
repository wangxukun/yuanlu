/**
 * CORS utilities for public read-only Bilibili Toy endpoints.
 * Pure module with no Next.js runtime dependencies.
 *
 * Bilibili Toy pages may run inside sandboxed iframes (Origin: null),
 * *.hdslb.com, *.bilibili.com, or native App WebViews. Because /api/toy/pack
 * is strictly public, read-only, and non-credentialed, Access-Control-Allow-Origin: *
 * is safe and required for reliable cross-origin delivery.
 */

const ALLOWED_EXACT_ORIGINS = new Set([
  "https://www.bilibili.com",
  "https://m.bilibili.com",
  "null",
]);

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/([a-z0-9-]+\.)*bilibili\.com$/i,
  /^https:\/\/([a-z0-9-]+\.)*hdslb\.com$/i,
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i,
];

/**
 * Returns true if the given Origin header belongs to Bilibili Toy or local dev.
 */
export function isAllowedToyOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin));
}

/**
 * Builds CORS response headers for public non-credentialed Toy GET endpoints.
 */
export function buildToyCorsHeaders(
  _origin: string | null | undefined,
  extraHeaders: Record<string, string> = {},
): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    ...extraHeaders,
  };
}
