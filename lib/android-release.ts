import fs from "node:fs";
import path from "node:path";

export interface AndroidReleaseRawConfig {
  latestVersionCode: number;
  latestVersionName: string;
  minSupportedVersionCode: number;
  forceUpdate: boolean;
  releaseNotes: string;
  apkOssKey?: string;
  apkUrl?: string;
  apkPublicRead?: boolean;
  sha256: string;
  fileSizeBytes: number;
  publishedAt?: string;
}

export interface AndroidReleaseResponseData {
  platform: "android";
  latestVersionCode: number;
  latestVersionName: string;
  minSupportedVersionCode: number;
  forceUpdate: boolean;
  releaseNotes: string;
  apkUrl: string;
  sha256: string;
  fileSizeBytes: number;
  publishedAt: string | null;
}

export type SignOssKeyFn = (
  objectKey: string,
  expireSeconds: number,
) => Promise<string>;
export type SignOssUrlFn = (
  url: string,
  expireSeconds: number,
) => Promise<string | null>;

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

function parsePositiveInt(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function parseNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isInteger(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

function parseBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return false;
}

export function normalizeSha256(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toLowerCase();
  return SHA256_HEX_RE.test(normalized) ? normalized : "";
}

function normalizeReleaseNotes(value: unknown): string {
  if (typeof value !== "string") return "";
  // Support escaped "\n" in single-line .env values
  return value.replace(/\\n/g, "\n").trim();
}

export const DEFAULT_MANIFEST_RELATIVE_PATH = path.join(
  "config",
  "android-version.json",
);

/**
 * 从 JSON 清单文件或环境变量读取 Android 最新版本配置。
 * 优先级：
 * 1. ANDROID_VERSION_MANIFEST_PATH 指定的外部 JSON 清单文件（支持不重启热更新）
 * 2. 项目默认清单文件 config/android-version.json（存在即生效，改文件热更新不重启）
 * 3. 环境变量 ANDROID_LATEST_VERSION_CODE 等配置项（兜底）
 * 未配置（versionCode <= 0 或缺少版本名/下载地址）返回 null。
 */
export function loadAndroidReleaseRawConfig(
  env: Record<string, string | undefined> = process.env,
  deps: {
    readFileText?: (filePath: string) => string;
    fileExists?: (filePath: string) => boolean;
    cwd?: string;
  } = {},
): AndroidReleaseRawConfig | null {
  const readFileText =
    deps.readFileText ?? ((p: string) => fs.readFileSync(p, "utf8"));
  const fileExists = deps.fileExists ?? ((p: string) => fs.existsSync(p));
  const cwd = deps.cwd ?? process.cwd();

  const explicitPath = env.ANDROID_VERSION_MANIFEST_PATH?.trim();
  const candidatePaths = explicitPath
    ? [explicitPath]
    : [path.join(cwd, DEFAULT_MANIFEST_RELATIVE_PATH)];

  for (const manifestPath of candidatePaths) {
    if (!explicitPath && !fileExists(manifestPath)) continue;
    try {
      const raw = JSON.parse(readFileText(manifestPath)) as Record<
        string,
        unknown
      >;
      const parsed = parseRecordToConfig(raw);
      if (parsed) return parsed;
    } catch (err) {
      console.error(
        "[android-release] failed to load manifest file:",
        manifestPath,
        err,
      );
    }
  }

  return parseRecordToConfig({
    latestVersionCode: env.ANDROID_LATEST_VERSION_CODE,
    latestVersionName: env.ANDROID_LATEST_VERSION_NAME,
    minSupportedVersionCode: env.ANDROID_MIN_SUPPORTED_VERSION_CODE,
    forceUpdate: env.ANDROID_FORCE_UPDATE,
    releaseNotes: env.ANDROID_RELEASE_NOTES,
    apkOssKey: env.ANDROID_APK_OSS_KEY,
    apkUrl: env.ANDROID_APK_URL,
    apkPublicRead: env.ANDROID_APK_PUBLIC_READ,
    sha256: env.ANDROID_APK_SHA256,
    fileSizeBytes: env.ANDROID_APK_SIZE_BYTES,
    publishedAt: env.ANDROID_RELEASE_PUBLISHED_AT,
  });
}

function parseRecordToConfig(
  raw: Record<string, unknown>,
): AndroidReleaseRawConfig | null {
  const latestVersionCode = parsePositiveInt(
    raw.latestVersionCode ?? raw.versionCode,
    0,
  );
  const latestVersionName =
    typeof (raw.latestVersionName ?? raw.versionName) === "string"
      ? String(raw.latestVersionName ?? raw.versionName).trim()
      : "";
  const apkOssKey =
    typeof raw.apkOssKey === "string" ? raw.apkOssKey.trim() : "";
  const apkUrl = typeof raw.apkUrl === "string" ? raw.apkUrl.trim() : "";

  if (latestVersionCode <= 0 || !latestVersionName || (!apkOssKey && !apkUrl)) {
    return null;
  }

  return {
    latestVersionCode,
    latestVersionName,
    minSupportedVersionCode: parsePositiveInt(raw.minSupportedVersionCode, 1),
    forceUpdate: parseBool(raw.forceUpdate),
    releaseNotes: normalizeReleaseNotes(raw.releaseNotes),
    apkOssKey: apkOssKey || undefined,
    apkUrl: apkUrl || undefined,
    apkPublicRead: parseBool(raw.apkPublicRead),
    sha256: normalizeSha256(raw.sha256),
    fileSizeBytes: parseNonNegativeInt(raw.fileSizeBytes, 0),
    publishedAt:
      typeof raw.publishedAt === "string" && raw.publishedAt.trim() !== ""
        ? raw.publishedAt.trim()
        : undefined,
  };
}

const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?$/i;

/**
 * 从反向代理请求头解析对外公网 Origin（适配 HTTPS 加速网关 / Nginx）：
 * 优先取 x-forwarded-host / host；公网域名默认 https，本地调试保留 http。
 */
export function resolvePublicOrigin(
  getHeader: (name: string) => string | null | undefined,
  fallbackOrigin: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const rawHost = (getHeader("x-forwarded-host") || getHeader("host") || "")
    .split(",")[0]
    .trim();

  if (rawHost) {
    const isLocal = LOCAL_HOST_RE.test(rawHost);
    const rawProto = (getHeader("x-forwarded-proto") || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    const proto =
      rawProto === "http" || rawProto === "https"
        ? isLocal
          ? rawProto
          : "https"
        : isLocal
          ? "http"
          : "https";
    return `${proto}://${rawHost}`;
  }

  const envBase = (
    env.APP_PUBLIC_BASE_URL ||
    env.NEXT_PUBLIC_APP_URL ||
    env.NEXTAUTH_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (envBase && /^https?:\/\//i.test(envBase)) {
    return envBase;
  }

  return fallbackOrigin.replace(/\/+$/, "");
}

/**
 * 判断 URL 是否为尚未签名的阿里云 OSS 私有直链（需动态签发临时访问凭证）。
 */
export function isUnsignedAliyunOssUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname.endsWith(".aliyuncs.com") &&
      !parsed.searchParams.has("Signature") &&
      !parsed.searchParams.has("x-oss-signature")
    );
  } catch {
    return false;
  }
}

/**
 * 将原始发布配置解析为返回给 Android 客户端的版本响应：
 * - 若配置了非默认 OSS 域名的公网/CDN URL（apkUrl 且非 *.aliyuncs.com），原样返回；
 * - 若配置了 apkOssKey 或默认 OSS 域名地址，且提供了 downloadBaseUrl，则返回同域流式下载接口
 *   `${downloadBaseUrl}/api/mobile/v1/app/download?versionCode=...`（避免阿里云默认 OSS 域名公网下载 .apk 触发 400 ApkDownloadForbidden）；
 * - 若未提供 downloadBaseUrl（向后兼容单测/直签场景），回落至 OSS 临时签名链接。
 */
export async function resolveAndroidReleaseResponse(
  raw: AndroidReleaseRawConfig | null,
  deps: {
    signOssKey: SignOssKeyFn;
    signOssUrl: SignOssUrlFn;
    downloadBaseUrl?: string;
    downloadSource?: string;
    ttlSeconds?: number;
  },
): Promise<AndroidReleaseResponseData | null> {
  if (!raw) return null;

  const ttl = deps.ttlSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
  const base = deps.downloadBaseUrl?.trim().replace(/\/+$/, "") || "";
  const sourceSuffix = deps.downloadSource?.trim()
    ? `&source=${encodeURIComponent(deps.downloadSource.trim())}`
    : "";
  let resolvedUrl = "";

  if (raw.apkUrl && !isUnsignedAliyunOssUrl(raw.apkUrl)) {
    resolvedUrl = raw.apkUrl;
  } else if (base && (raw.apkOssKey || raw.apkUrl)) {
    resolvedUrl = `${base}/api/mobile/v1/app/download?versionCode=${raw.latestVersionCode}${sourceSuffix}`;
  } else if (raw.apkOssKey) {
    resolvedUrl = await deps.signOssKey(raw.apkOssKey, ttl);
  } else if (raw.apkUrl) {
    if (!raw.apkPublicRead && isUnsignedAliyunOssUrl(raw.apkUrl)) {
      resolvedUrl = (await deps.signOssUrl(raw.apkUrl, ttl)) ?? raw.apkUrl;
    } else {
      resolvedUrl = raw.apkUrl;
    }
  }

  if (!resolvedUrl || !/^https?:\/\//i.test(resolvedUrl)) {
    return null;
  }

  return {
    platform: "android",
    latestVersionCode: raw.latestVersionCode,
    latestVersionName: raw.latestVersionName,
    minSupportedVersionCode: raw.minSupportedVersionCode,
    forceUpdate: raw.forceUpdate,
    releaseNotes: raw.releaseNotes,
    apkUrl: resolvedUrl,
    sha256: raw.sha256,
    fileSizeBytes: raw.fileSizeBytes,
    publishedAt: raw.publishedAt ?? null,
  };
}
