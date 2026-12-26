import crypto from "crypto";

const BILIBILI_TOY_ISS = "https://api.bilibili.com/x/toy";
const BILIBILI_TOY_JWKS_URL =
  "https://api.bilibili.com/x/toy/open/identity/jwks";
const BILIBILI_TOY_VERIFY_URL =
  "https://api.bilibili.com/x/toy/open/identity/verify";
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface JwkEntry {
  kid?: string;
  kty: string;
  crv?: string;
  alg?: string;
  x?: string;
  y?: string;
  [key: string]: unknown;
}

interface ToyJwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface ToyJwtPayload {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  iat?: number;
  jti?: string;
}

export interface VerifiedToyIdentity {
  toyOpenId: string;
  jti?: string;
  exp?: number;
  source: "jwks" | "remote_verify" | "dev_fallback";
}

export interface ToyIdentityVerifyDeps {
  fetchFn?: typeof fetch;
  nowSec?: () => number;
  expectedToyId?: string;
  allowDevFallback?: boolean;
}

let cachedJwks: { fetchedAt: number; keys: JwkEntry[] } | null = null;

function base64UrlToBuffer(input: string): Buffer {
  const padded = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(input.length / 4) * 4, "=");
  return Buffer.from(padded, "base64");
}

function parseJsonSegment<T>(segment: string): T | null {
  try {
    return JSON.parse(base64UrlToBuffer(segment).toString("utf8")) as T;
  } catch {
    return null;
  }
}

async function loadJwksKeys(
  fetchFn: typeof fetch,
  forceRefresh = false,
): Promise<JwkEntry[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedJwks &&
    now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS
  ) {
    return cachedJwks.keys;
  }

  const res = await fetchFn(BILIBILI_TOY_JWKS_URL, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`JWKS fetch failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    keys?: JwkEntry[];
    data?: { keys?: JwkEntry[] };
  };
  const keys = body.keys ?? body.data?.keys ?? [];
  if (keys.length === 0) {
    throw new Error("JWKS response contained no keys");
  }
  cachedJwks = { fetchedAt: now, keys };
  return keys;
}

function verifyEs256Signature(
  signingInput: string,
  signatureB64Url: string,
  jwk: JwkEntry,
): boolean {
  try {
    const publicKey = crypto.createPublicKey({
      key: jwk as crypto.JsonWebKey,
      format: "jwk",
    });
    const sigBuf = base64UrlToBuffer(signatureB64Url);
    // JWS ES256 encodes signature as IEEE P1363 (64-byte raw r||s).
    return crypto.verify(
      "sha256",
      Buffer.from(signingInput, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sigBuf,
    );
  } catch {
    return false;
  }
}

function matchesAudience(
  aud: string | string[] | undefined,
  expectedToyId?: string,
): boolean {
  if (!expectedToyId) {
    // When toy ID env is not yet configured, still ensure aud uses toy:<id> namespace.
    const list = Array.isArray(aud) ? aud : aud ? [aud] : [];
    return list.some((a) => typeof a === "string" && a.startsWith("toy:"));
  }
  const target = `toy:${expectedToyId}`;
  return Array.isArray(aud) ? aud.includes(target) : aud === target;
}

/**
 * Verifies a Bilibili Toy ES256 identity token via local JWKS signature verification
 * with optional Bilibili remote verify fallback.
 */
export async function verifyBilibiliToyIdentityToken(
  token: string,
  deps: ToyIdentityVerifyDeps = {},
): Promise<VerifiedToyIdentity | null> {
  const fetchFn = deps.fetchFn ?? fetch;
  const nowSec = deps.nowSec ?? (() => Math.floor(Date.now() / 1000));
  const expectedToyId =
    deps.expectedToyId ?? process.env.BILIBILI_TOY_EARBENCH_ID?.trim();

  if (!token || token.length > 4096) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = parseJsonSegment<ToyJwtHeader>(headerSeg);
  const payload = parseJsonSegment<ToyJwtPayload>(payloadSeg);
  if (!header || !payload) return null;

  if (header.alg !== "ES256") return null;
  if (payload.iss !== BILIBILI_TOY_ISS) return null;
  if (!payload.sub || typeof payload.sub !== "string") return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec() - 30) {
    return null;
  }
  if (!matchesAudience(payload.aud, expectedToyId)) return null;

  const signingInput = `${headerSeg}.${payloadSeg}`;

  try {
    let keys = await loadJwksKeys(fetchFn, false);
    const tryKeys = (list: JwkEntry[]) => {
      const candidates = header.kid
        ? list.filter((k) => !k.kid || k.kid === header.kid)
        : list;
      return candidates.some((k) =>
        verifyEs256Signature(signingInput, sigSeg, k),
      );
    };

    if (tryKeys(keys)) {
      return {
        toyOpenId: payload.sub,
        jti: payload.jti,
        exp: payload.exp,
        source: "jwks",
      };
    }

    // Key rotation retry once.
    keys = await loadJwksKeys(fetchFn, true);
    if (tryKeys(keys)) {
      return {
        toyOpenId: payload.sub,
        jti: payload.jti,
        exp: payload.exp,
        source: "jwks",
      };
    }
  } catch (err) {
    console.warn(
      "[toy-identity] JWKS verify failed, trying remote verify:",
      err,
    );
  }

  // Fallback to Bilibili's official verify endpoint when Toy ID is known.
  if (expectedToyId) {
    try {
      const url = `${BILIBILI_TOY_VERIFY_URL}?id=${encodeURIComponent(expectedToyId)}&token=${encodeURIComponent(token)}`;
      const res = await fetchFn(url, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) {
        const body = (await res.json()) as {
          code?: number;
          data?: { valid?: boolean; toy_open_id?: string };
        };
        if (body.code === 0 && body.data?.valid && body.data.toy_open_id) {
          return {
            toyOpenId: body.data.toy_open_id,
            jti: payload.jti,
            exp: payload.exp,
            source: "remote_verify",
          };
        }
      }
    } catch (err) {
      console.warn("[toy-identity] remote verify failed:", err);
    }
  }

  return null;
}

/**
 * Clears in-memory JWKS cache (for deterministic unit tests).
 */
export function clearToyJwksCache(): void {
  cachedJwks = null;
}
