export type AndroidDownloadSource = "web" | "in_app" | "direct";
export type VisitorPlatform = "android" | "wxapp" | "web";

const RANGE_START_ZERO_RE = /^bytes\s*=\s*0-(\d*)/i;

/**
 * Determine whether an APK download HTTP request should be counted as a download.
 * - Full requests (no Range header) are counted.
 * - Multi-part / resumable downloads are counted only on the first chunk starting at byte 0,
 *   excluding 1-byte probe requests (e.g. `bytes=0-0`) and subsequent chunks (`bytes=1024-...`).
 */
export function shouldCountApkDownload(rangeHeader?: string | null): boolean {
  if (!rangeHeader || !rangeHeader.trim()) return true;
  const firstSpec = rangeHeader.split(",")[0].trim();
  const match = RANGE_START_ZERO_RE.exec(firstSpec);
  if (!match) return false;
  const endStr = match[1];
  if (!endStr) return true; // open-ended: bytes=0-
  const endByte = Number.parseInt(endStr, 10);
  return Number.isFinite(endByte) && endByte >= 1;
}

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
