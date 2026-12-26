import { generateSignatureUrl, getObjectStream } from "@/lib/oss";
import { PACK_ID_PATTERN, type ToyCatalogRaw, type ToyPackRaw } from "./dto";

const DEFAULT_OSS_PREFIX = "yuanlu/toy-earbench";
const JSON_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SIGN_TTL_SECONDS = 3 * 60 * 60; // 3 hours
const MAX_CACHE_ENTRIES = 64;

interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
}

export interface EarBenchPackDeps {
  ossPrefix?: string;
  readJson?: <T>(objectKey: string) => Promise<T | null>;
  signUrl?: (objectKey: string, expireSec: number) => Promise<string>;
}

const jsonCache = new Map<string, CacheEntry<unknown>>();

async function streamToUtf8(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function defaultReadJson<T>(objectKey: string): Promise<T | null> {
  try {
    const { stream } = await getObjectStream(objectKey);
    const text = await streamToUtf8(stream);
    return JSON.parse(text) as T;
  } catch (err) {
    const code = (err as { code?: string; status?: number } | null)?.code;
    const status = (err as { status?: number } | null)?.status;
    if (code === "NoSuchKey" || status === 404) {
      return null;
    }
    console.error(`[toy-pack] Failed reading OSS object ${objectKey}:`, err);
    return null;
  }
}

async function getCachedOssJson<T>(
  objectKey: string,
  readJson: <R>(key: string) => Promise<R | null>,
): Promise<T | null> {
  const now = Date.now();
  const hit = jsonCache.get(objectKey);
  if (hit && now - hit.fetchedAt < JSON_CACHE_TTL_MS) {
    return hit.value as T;
  }

  const fresh = await readJson<T>(objectKey);
  if (!fresh) return null;

  if (jsonCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = jsonCache.keys().next().value;
    if (oldestKey) jsonCache.delete(oldestKey);
  }
  jsonCache.set(objectKey, { value: fresh, fetchedAt: now });
  return fresh;
}

function getPrefix(override?: string): string {
  const raw =
    override || process.env.OSS_TOY_EARBENCH_PREFIX || DEFAULT_OSS_PREFIX;
  return raw.replace(/^\/+|\/+$/g, "");
}

export const earbenchPackService = {
  clearCache(): void {
    jsonCache.clear();
  },

  async getCatalog(deps: EarBenchPackDeps = {}): Promise<ToyCatalogRaw | null> {
    const prefix = getPrefix(deps.ossPrefix);
    const readJson = deps.readJson ?? defaultReadJson;
    return getCachedOssJson<ToyCatalogRaw>(`${prefix}/catalog.json`, readJson);
  },

  async getSignedPack(
    packId: string,
    deps: EarBenchPackDeps = {},
  ): Promise<
    | { ok: true; pack: ToyPackRaw }
    | { ok: false; code: string; message: string }
  > {
    if (!PACK_ID_PATTERN.test(packId)) {
      return {
        ok: false,
        code: "INVALID_PACK_ID",
        message: "Invalid pack identifier",
      };
    }

    const prefix = getPrefix(deps.ossPrefix);
    const readJson = deps.readJson ?? defaultReadJson;
    const signUrl = deps.signUrl ?? generateSignatureUrl;

    const raw = await getCachedOssJson<ToyPackRaw>(
      `${prefix}/packs/${packId}.json`,
      readJson,
    );
    if (!raw) {
      return { ok: false, code: "PACK_NOT_FOUND", message: "Pack not found" };
    }

    // Batch-sign private OSS audio keys with 3-hour TTL; never mutate cached object.
    const signedClips = await Promise.all(
      raw.clips.map(async (clip) => {
        const key = clip.audioKey.startsWith(prefix)
          ? clip.audioKey
          : `${prefix}/${clip.audioKey.replace(/^\.?\//, "")}`;
        const signed = await signUrl(key, SIGN_TTL_SECONDS);
        return {
          ...clip,
          audioUrl: signed,
        };
      }),
    );

    return {
      ok: true,
      pack: {
        ...raw,
        clips: signedClips,
      },
    };
  },
};
