import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_EXACT_ORIGINS = new Set([
  "https://www.bilibilitoy.com",
  "https://bilibilitoy.com",
  "https://www.bilibili.com",
  "https://www.wxkzd.com",
]);

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  if (process.env.NODE_ENV !== "production") {
    return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }
  return false;
}

export function buildToyCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Toy-Identity-Token",
    "Access-Control-Max-Age": "86400",
  };
  if (origin && isAllowedOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function toyJsonResponse(
  req: NextRequest,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...buildToyCorsHeaders(req),
      ...(extraHeaders ?? {}),
    },
  });
}

export function toyOptionsResponse(req: NextRequest): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: buildToyCorsHeaders(req),
  });
}

/**
 * Extracts Bilibili Toy ES256 identity token from request headers.
 */
export function extractToyIdentityToken(req: NextRequest): string | null {
  const headerToken = req.headers.get("x-toy-identity-token")?.trim();
  if (headerToken) return headerToken;
  const authHeader = req.headers.get("authorization")?.trim();
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return null;
}

/**
 * Derives a deterministic privacy-preserving guest key for unauthenticated
 * report-code generation so guests can still claim reports on Yuanlu Web.
 */
export function buildGuestFingerprint(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const ip = forwarded || realIp || "unknown";
  const ua = req.headers.get("user-agent")?.slice(0, 120) || "ua";
  const secret = process.env.NEXTAUTH_SECRET || "earbench-guest-salt";
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${ip}|${ua}`)
    .digest("hex")
    .slice(0, 32);
  return `guest:${digest}`;
}
