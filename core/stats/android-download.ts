export type AndroidDownloadSource = "web" | "in_app" | "direct";
export type VisitorPlatform = "android" | "wxapp" | "web";

const SINGLE_BYTE_PROBE_RE = /^bytes\s*=\s*0\s*-\s*0$/i;
const SUFFIX_RANGE_RE = /^bytes\s*=\s*-\d+$/i;
const VALID_RANGE_RE = /^bytes\s*=\s*\d+\s*-\s*\d*$/i;

export const DEFAULT_DOWNLOAD_DEDUP_WINDOW_MS = 60_000;
const MAX_DEDUP_ENTRIES = 2000;

/**
 * Determine whether a GET APK download request carries a real download payload
 * rather than a 1-byte/suffix metadata probe.
 *
 * Multi-part / resumable downloads (including `bytes=0-0` probe followed by
 * `bytes=1-<end>` resume, or concurrent range chunks) are deduplicated per
 * (ip, versionCode) via `createDownloadDeduper` instead of hard-requiring offset 0.
 */
export function shouldCountApkDownload(rangeHeader?: string | null): boolean {
  if (!rangeHeader || !rangeHeader.trim()) return true;
  const firstSpec = rangeHeader.split(",")[0].trim();
  if (SINGLE_BYTE_PROBE_RE.test(firstSpec)) return false;
  if (SUFFIX_RANGE_RE.test(firstSpec)) return false;
  return VALID_RANGE_RE.test(firstSpec);
}

/**
 * Build a short-window deduplicator keyed by `${ip}|${versionCode}` so concurrent
 * range threads and immediate retries from the same client count once.
 */
export function createDownloadDeduper(
  windowMs: number = DEFAULT_DOWNLOAD_DEDUP_WINDOW_MS,
) {
  const recent = new Map<string, number>();

  function prune(nowMs: number) {
    if (recent.size <= MAX_DEDUP_ENTRIES) return;
    for (const [k, ts] of recent) {
      if (nowMs - ts >= windowMs) {
        recent.delete(k);
      }
    }
  }

  return function shouldRecord(
    key: string,
    nowMs: number = Date.now(),
  ): boolean {
    const prev = recent.get(key);
    if (prev !== undefined && nowMs - prev < windowMs) {
      return false;
    }
    recent.set(key, nowMs);
    prune(nowMs);
    return true;
  };
}

export const shouldRecordDownloadNow = createDownloadDeduper();

/**
 * Resolve normalized download source from explicit query param, Referer, or User-Agent.
 */
export function resolveDownloadSource(params: {
  querySource?: string | null;
  referer?: string | null;
  userAgent?: string | null;
}): AndroidDownloadSource {
  const q = (params.querySource || "").trim().toLowerCase();
  if (q === "web" || q === "web_download") return "web";
  if (q === "in_app" || q === "in_app_update" || q === "app") return "in_app";

  const referer = (params.referer || "").trim().toLowerCase();
  if (referer.includes("/download")) return "web";

  const ua = (params.userAgent || "").trim();
  if (/okhttp|dalvik|yuanluandroid/i.test(ua)) return "in_app";

  return "direct";
}

/**
 * Classify a VisitorLog path into its client platform namespace.
 */
export function classifyVisitorPlatform(path: string): VisitorPlatform {
  if (path.startsWith("android/")) return "android";
  if (path.startsWith("wxapp/")) return "wxapp";
  return "web";
}
