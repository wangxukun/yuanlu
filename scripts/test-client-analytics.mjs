/**
 * scripts/test-client-analytics.mjs — Android 下载防重、来源解析与多端路径分类单测
 *
 * 运行：node scripts/test-client-analytics.mjs
 */
import {
  classifyVisitorPlatform,
  createDownloadDeduper,
  resolveDownloadSource,
  shouldCountApkDownload,
} from "../core/stats/android-download.ts";
import { resolveAndroidReleaseResponse } from "../lib/android-release.ts";

let failed = 0;
function assert(cond, msg) {
  if (cond) {
    console.log("PASS:", msg);
  } else {
    console.error("FAIL:", msg);
    failed++;
  }
}

console.log("━━━ 一、APK 下载 Range 有效载荷判断与 60s 防重 ━━━");
assert(
  shouldCountApkDownload(undefined) === true,
  "无 Range 头（完整下载）可进入计数",
);
assert(shouldCountApkDownload("") === true, "空 Range 头可进入计数");
assert(
  shouldCountApkDownload("bytes=0-") === true,
  "开放首片 bytes=0- 可进入计数",
);
assert(
  shouldCountApkDownload("bytes=0-1048575") === true,
  "分片下载首片 bytes=0-1048575 可进入计数",
);
assert(
  shouldCountApkDownload("bytes=0-0") === false,
  "单字节探测请求 bytes=0-0 不计入下载",
);
assert(
  shouldCountApkDownload("bytes=1-18831866") === true,
  "探测后从第 1 字节续传 bytes=1-18831866 可进入计数（防漏计）",
);
assert(
  shouldCountApkDownload("bytes=1048576-2097151") === true,
  "多线程分片 bytes=1048576-2097151 交由 60s 滑窗去重处理",
);
assert(
  shouldCountApkDownload("bytes=-500") === false,
  "后缀范围请求 bytes=-500 不计入下载",
);

const dedup = createDownloadDeduper(60_000);
const t0 = 1_700_000_000_000;
assert(dedup("1.2.3.4|2", t0) === true, "同 IP 同版本首条有效请求计 1 次");
assert(
  dedup("1.2.3.4|2", t0 + 100) === false &&
    dedup("1.2.3.4|2", t0 + 59_999) === false,
  "同 IP 同版本 60s 内并发分片/续传不重复计入",
);
assert(
  dedup("1.2.3.4|2", t0 + 60_000) === true,
  "同 IP 同版本超过 60s 再次下载重新计 1 次",
);
assert(
  dedup("5.6.7.8|2", t0 + 100) === true &&
    dedup("1.2.3.4|3", t0 + 100) === true,
  "不同 IP 或不同版本号各自独立计数",
);

console.log("━━━ 二、下载来源归因解析 ━━━");
assert(
  resolveDownloadSource({ querySource: "web" }) === "web",
  "显式 query source=web 归类为 web",
);
assert(
  resolveDownloadSource({ querySource: "in_app" }) === "in_app",
  "显式 query source=in_app 归类为 in_app",
);
assert(
  resolveDownloadSource({
    referer: "https://www.wxkzd.com/download",
    userAgent: "Mozilla/5.0",
  }) === "web",
  "无 query 但 Referer 含 /download 归类为 web",
);
assert(
  resolveDownloadSource({
    userAgent: "okhttp/4.12.0",
  }) === "in_app",
  "无 query 但 UA 为 okhttp 归类为 in_app",
);
assert(
  resolveDownloadSource({
    userAgent: "curl/8.4.0",
  }) === "direct",
  "其他直链下载归类为 direct",
);

console.log("━━━ 三、VisitorLog 路径平台归类 ━━━");
assert(
  classifyVisitorPlatform("android/discover") === "android",
  "android/ 前缀归类为 android",
);
assert(
  classifyVisitorPlatform("wxapp/pages/home/index") === "wxapp",
  "wxapp/ 前缀归类为 wxapp",
);
assert(classifyVisitorPlatform("/download") === "web", "/download 归类为 web");

console.log("━━━ 四、版本检查接口附带 downloadSource=in_app ━━━");
const resolvedInApp = await resolveAndroidReleaseResponse(
  {
    latestVersionCode: 3,
    latestVersionName: "1.2.0",
    minSupportedVersionCode: 1,
    forceUpdate: false,
    releaseNotes: "",
    apkOssKey: "yuanlu/releases/android/yuanlu-v1.2.0-release.apk",
    sha256: "a".repeat(64),
    fileSizeBytes: 1000,
  },
  {
    signOssKey: async () => "",
    signOssUrl: async (u) => u,
    downloadBaseUrl: "https://www.wxkzd.com",
    downloadSource: "in_app",
  },
);
assert(
  resolvedInApp !== null &&
    resolvedInApp.apkUrl ===
      "https://www.wxkzd.com/api/mobile/v1/app/download?versionCode=3&source=in_app",
  "传入 downloadSource=in_app 时生成带 &source=in_app 的同源下载链接",
);

if (failed > 0) {
  console.error(`\n${failed} assertion(s) failed.`);
  process.exit(1);
}
console.log("\nAll client-analytics tests passed!");
