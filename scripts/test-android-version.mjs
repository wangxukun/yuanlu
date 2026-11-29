/**
 * scripts/test-android-version.mjs — Android 版本检查纯逻辑单测
 *
 * 运行：node scripts/test-android-version.mjs
 */
import {
  isUnsignedAliyunOssUrl,
  loadAndroidReleaseRawConfig,
  normalizeSha256,
  resolveAndroidReleaseResponse,
  resolvePublicOrigin,
} from "../lib/android-release.ts";

let failed = 0;
function assert(cond, msg) {
  if (cond) {
    console.log("PASS:", msg);
  } else {
    console.error("FAIL:", msg);
    failed++;
  }
}

const VALID_SHA =
  "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0";

console.log("━━━ 一、环境变量与清单解析 ━━━");
const noFileDeps = { fileExists: () => false };
assert(
  loadAndroidReleaseRawConfig({}, noFileDeps) === null,
  "未配置任何版本信息且无清单文件时返回 null",
);

const envCfg = loadAndroidReleaseRawConfig(
  {
    ANDROID_LATEST_VERSION_CODE: "2",
    ANDROID_LATEST_VERSION_NAME: "1.1.0",
    ANDROID_MIN_SUPPORTED_VERSION_CODE: "1",
    ANDROID_FORCE_UPDATE: "false",
    ANDROID_RELEASE_NOTES: "1. 新增应用内检查更新\\n2. 优化播放体验",
    ANDROID_APK_OSS_KEY: "yuanlu/releases/android/yuanlu-v1.1.0-release.apk",
    ANDROID_APK_SHA256: VALID_SHA.toUpperCase(),
    ANDROID_APK_SIZE_BYTES: "18782635",
    ANDROID_RELEASE_PUBLISHED_AT: "2026-11-29T14:00:00.000Z",
  },
  noFileDeps,
);

assert(envCfg !== null, "合法环境变量解析成功");
assert(envCfg.latestVersionCode === 2, "versionCode 解析为整数 2");
assert(envCfg.latestVersionName === "1.1.0", "versionName 为 1.1.0");
assert(envCfg.forceUpdate === false, "forceUpdate 解析为 false");
assert(
  envCfg.releaseNotes === "1. 新增应用内检查更新\n2. 优化播放体验",
  "releaseNotes 正确反转义 \\n",
);
assert(envCfg.sha256 === VALID_SHA, "sha256 归一化为小写 64 位 hex");
assert(envCfg.fileSizeBytes === 18782635, "fileSizeBytes 解析为整数");

assert(normalizeSha256("not-a-sha") === "", "非法 sha256 被过滤为空串");

console.log(
  "━━━ 二、JSON 清单文件优先于环境变量（含默认 config/android-version.json）━━━",
);
const fileCfg = loadAndroidReleaseRawConfig(
  {
    ANDROID_VERSION_MANIFEST_PATH: "/fake/android-version.json",
    ANDROID_LATEST_VERSION_CODE: "2",
    ANDROID_LATEST_VERSION_NAME: "1.1.0",
    ANDROID_APK_OSS_KEY: "old.apk",
  },
  {
    readFileText: () =>
      JSON.stringify({
        versionCode: 3,
        versionName: "1.2.0",
        forceUpdate: true,
        minSupportedVersionCode: 2,
        releaseNotes: "重大安全更新",
        apkOssKey: "yuanlu/releases/android/yuanlu-v1.2.0-release.apk",
        sha256: VALID_SHA,
        fileSizeBytes: 19000000,
      }),
  },
);
assert(
  fileCfg !== null && fileCfg.latestVersionCode === 3,
  "清单文件优先覆盖环境变量",
);
assert(fileCfg.forceUpdate === true, "清单文件 forceUpdate=true 生效");
assert(fileCfg.minSupportedVersionCode === 2, "minSupportedVersionCode=2 生效");

const defaultRepoManifest = loadAndroidReleaseRawConfig({});
assert(
  defaultRepoManifest !== null &&
    defaultRepoManifest.latestVersionCode === 2 &&
    defaultRepoManifest.latestVersionName === "1.1.0" &&
    defaultRepoManifest.apkOssKey ===
      "yuanlu/releases/android/yuanlu-v1.1.0-release.apk" &&
    defaultRepoManifest.sha256.length === 64,
  "默认自动加载仓库内 config/android-version.json (v1.1.0)",
);

console.log("━━━ 三、阿里云 OSS 私有桶自动签发临时 URL ━━━");
assert(
  isUnsignedAliyunOssUrl(
    "https://yuanlu-bucket.oss-cn-hangzhou.aliyuncs.com/yuanlu/releases/android/yuanlu-v1.1.0-release.apk",
  ) === true,
  "未签名阿里云 OSS URL 被识别为需要签名",
);
assert(
  isUnsignedAliyunOssUrl(
    "https://yuanlu-bucket.oss-cn-hangzhou.aliyuncs.com/yuanlu/releases/android/yuanlu-v1.1.0-release.apk?OSSAccessKeyId=x&Expires=1&Signature=y",
  ) === false,
  "已带 Signature 参数的 OSS URL 不重复签名",
);

const resolvedFromKey = await resolveAndroidReleaseResponse(envCfg, {
  signOssKey: async (key, ttl) =>
    `https://yuanlu-bucket.oss-cn-hangzhou.aliyuncs.com/${key}?Expires=${ttl}&Signature=mock`,
  signOssUrl: async (url) => url,
});
assert(
  resolvedFromKey !== null &&
    resolvedFromKey.apkUrl.includes(
      "yuanlu/releases/android/yuanlu-v1.1.0-release.apk",
    ) &&
    resolvedFromKey.apkUrl.includes("Signature=mock"),
  "apkOssKey 经 signOssKey 生成临时签名下载链接",
);

const resolvedFromPrivateOssUrl = await resolveAndroidReleaseResponse(
  {
    latestVersionCode: 2,
    latestVersionName: "1.1.0",
    minSupportedVersionCode: 1,
    forceUpdate: false,
    releaseNotes: "",
    apkUrl:
      "https://yuanlu-bucket.oss-cn-hangzhou.aliyuncs.com/yuanlu/releases/android/yuanlu-v1.1.0-release.apk",
    sha256: VALID_SHA,
    fileSizeBytes: 100,
  },
  {
    signOssKey: async () => "",
    signOssUrl: async (url) => `${url}?Signature=signed`,
  },
);
assert(
  resolvedFromPrivateOssUrl !== null &&
    resolvedFromPrivateOssUrl.apkUrl.endsWith("?Signature=signed"),
  "私有 OSS 完整 URL 自动签名防 403",
);

const resolvedPublicCdn = await resolveAndroidReleaseResponse(
  {
    latestVersionCode: 2,
    latestVersionName: "1.1.0",
    minSupportedVersionCode: 1,
    forceUpdate: false,
    releaseNotes: "",
    apkUrl: "https://cdn.wxkzd.com/releases/yuanlu-v1.1.0-release.apk",
    sha256: VALID_SHA,
    fileSizeBytes: 100,
  },
  {
    signOssKey: async () => "",
    signOssUrl: async () => "should-not-be-called",
  },
);
assert(
  resolvedPublicCdn !== null &&
    resolvedPublicCdn.apkUrl ===
      "https://cdn.wxkzd.com/releases/yuanlu-v1.1.0-release.apk",
  "自定义 CDN 公网 URL 原样返回",
);

console.log("━━━ 四、同域流式下载代理与公网 Origin 解析 ━━━");
const resolvedViaProxy = await resolveAndroidReleaseResponse(envCfg, {
  signOssKey: async () => "should-not-use-default-oss-public-url",
  signOssUrl: async (url) => url,
  downloadBaseUrl: "https://www.wxkzd.com/",
});
assert(
  resolvedViaProxy !== null &&
    resolvedViaProxy.apkUrl ===
      "https://www.wxkzd.com/api/mobile/v1/app/download?versionCode=2",
  "提供 downloadBaseUrl 时 OSS APK 自动切至同域流式下载路由（规避 ApkDownloadForbidden）",
);

const originFromProxyHeaders = resolvePublicOrigin(
  (name) =>
    ({
      "x-forwarded-host": "www.wxkzd.com",
      "x-forwarded-proto": "http",
    })[name],
  "http://127.0.0.1:3000",
  {},
);
assert(
  originFromProxyHeaders === "https://www.wxkzd.com",
  "公网域名经 HTTPS 加速网关强制解析为 https://www.wxkzd.com",
);

const originLocal = resolvePublicOrigin(
  (name) => ({ host: "127.0.0.1:3000" })[name],
  "http://127.0.0.1:3000",
  {},
);
assert(
  originLocal === "http://127.0.0.1:3000",
  "本地联调保留 http://127.0.0.1:3000",
);

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed.`);
  process.exit(1);
}
console.log("\nAll android-version backend tests passed!");
