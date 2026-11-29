/**
 * scripts/publish-android-release.mjs
 *
 * 将本地签名 APK（如 yuanlu-v1.1.0-release.apk）上传至阿里云 OSS，
 * 并输出可直接配置到服务端环境变量或 JSON 清单的版本元数据（含 SHA-256 与文件大小）。
 *
 * 用法：
 *   node scripts/publish-android-release.mjs <apkPath> [--versionCode 2] [--versionName 1.1.0] [--notes "更新说明"] [--force] [--ossKey yuanlu/releases/android/yuanlu-v1.1.0-release.apk]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import OSS from "ali-oss";

function loadDotEnvIfPresent(envFilePath) {
  if (!fs.existsSync(envFilePath)) return;
  const lines = fs.readFileSync(envFilePath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (process.env[key] !== undefined) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function parseArgs(argv) {
  const result = {
    apkPath: "",
    versionCode: 0,
    versionName: "",
    minSupportedVersionCode: 1,
    notes: "",
    force: false,
    ossKey: "",
    dryRun: false,
    writeManifest: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--versionCode")
      result.versionCode = Number.parseInt(argv[++i] || "0", 10);
    else if (arg === "--versionName") result.versionName = argv[++i] || "";
    else if (arg === "--minSupportedVersionCode")
      result.minSupportedVersionCode = Number.parseInt(argv[++i] || "1", 10);
    else if (arg === "--notes") result.notes = argv[++i] || "";
    else if (arg === "--force") result.force = true;
    else if (arg === "--ossKey") result.ossKey = argv[++i] || "";
    else if (arg === "--dry-run") result.dryRun = true;
    else if (arg === "--write") result.writeManifest = true;
    else if (!arg.startsWith("--") && !result.apkPath) result.apkPath = arg;
  }
  return result;
}

async function computeSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function main() {
  loadDotEnvIfPresent(path.resolve(process.cwd(), ".env"));
  const args = parseArgs(process.argv.slice(2));
  if (!args.apkPath) {
    console.error(
      '用法: node scripts/publish-android-release.mjs <apkPath> --versionCode 2 --versionName 1.1.0 [--notes "..."] [--force] [--dry-run]',
    );
    process.exit(1);
  }

  const absPath = path.resolve(args.apkPath);
  if (!fs.existsSync(absPath)) {
    console.error("找不到 APK 文件:", absPath);
    process.exit(1);
  }

  const fileName = path.basename(absPath);
  const stat = fs.statSync(absPath);
  const sha256 = await computeSha256(absPath);
  const ossKey = args.ossKey || `yuanlu/releases/android/${fileName}`;

  if (!args.dryRun) {
    const { OSS_REGION, OSS_ACCESS_KEY_ID, OSS_ACCESS_KEY_SECRET, OSS_BUCKET } =
      process.env;
    if (
      !OSS_REGION ||
      !OSS_ACCESS_KEY_ID ||
      !OSS_ACCESS_KEY_SECRET ||
      !OSS_BUCKET
    ) {
      console.error(
        "缺少 OSS 环境变量（OSS_REGION / OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET / OSS_BUCKET）",
      );
      process.exit(1);
    }
    const client = new OSS({
      region: OSS_REGION,
      accessKeyId: OSS_ACCESS_KEY_ID,
      accessKeySecret: OSS_ACCESS_KEY_SECRET,
      bucket: OSS_BUCKET,
      secure: true,
    });
    console.log(
      `正在上传 ${fileName} (${stat.size} bytes) 到 OSS: ${ossKey} ...`,
    );
    await client.put(ossKey, absPath, {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
    console.log("OSS 上传成功！");
  } else {
    console.log("[dry-run] 跳过 OSS 上传，仅生成版本元数据。");
  }

  const publishedAt = new Date().toISOString();
  const manifest = {
    latestVersionCode: args.versionCode || 2,
    latestVersionName: args.versionName || "1.1.0",
    minSupportedVersionCode: args.minSupportedVersionCode || 1,
    forceUpdate: args.force,
    releaseNotes: (args.notes || "优化体验并修复已知问题").replace(
      /\\n/g,
      "\n",
    ),
    apkOssKey: ossKey,
    sha256,
    fileSizeBytes: stat.size,
    publishedAt,
  };

  if (args.writeManifest) {
    const manifestPath = path.resolve(
      process.cwd(),
      "config",
      "android-version.json",
    );
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
    console.log(`\n已写入清单文件: ${manifestPath}`);
  }

  console.log(
    "\n=== 方案 A：服务端 JSON 清单（默认读取 config/android-version.json，亦可用 ANDROID_VERSION_MANIFEST_PATH 覆盖）===",
  );
  console.log(JSON.stringify(manifest, null, 2));

  console.log("\n=== 方案 2：写入服务端 .env 环境变量 ===");
  console.log(`ANDROID_LATEST_VERSION_CODE=${manifest.latestVersionCode}`);
  console.log(`ANDROID_LATEST_VERSION_NAME=${manifest.latestVersionName}`);
  console.log(
    `ANDROID_MIN_SUPPORTED_VERSION_CODE=${manifest.minSupportedVersionCode}`,
  );
  console.log(`ANDROID_FORCE_UPDATE=${manifest.forceUpdate}`);
  console.log(
    `ANDROID_RELEASE_NOTES="${manifest.releaseNotes.replace(/\n/g, "\\n").replace(/"/g, '\\"')}"`,
  );
  console.log(`ANDROID_APK_OSS_KEY=${manifest.apkOssKey}`);
  console.log(`ANDROID_APK_SHA256=${manifest.sha256}`);
  console.log(`ANDROID_APK_SIZE_BYTES=${manifest.fileSizeBytes}`);
  console.log(`ANDROID_RELEASE_PUBLISHED_AT=${manifest.publishedAt}`);
}

main().catch((err) => {
  console.error("发布失败:", err);
  process.exit(1);
});
