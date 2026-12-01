import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { extractOssKey, getObjectStream } from "@/lib/oss";
import { loadAndroidReleaseRawConfig } from "@/lib/android-release";
import { authWithMobile } from "@/core/auth/guard";
import { normalizeIp } from "@/core/utils/ip";
import {
  resolveDownloadSource,
  shouldCountApkDownload,
  shouldRecordDownloadNow,
} from "@/core/stats/android-download";
import { recordConversionEvent } from "@/lib/track";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function buildBaseDownloadHeaders(
  versionName: string,
  fileSizeBytes: number,
): Headers {
  const safeVersion = versionName.replace(/[^A-Za-z0-9._-]/g, "_");
  const downloadFileName = `yuanlu-v${safeVersion}-release.apk`;

  const respHeaders = new Headers();
  respHeaders.set("Content-Type", "application/vnd.android.package-archive");
  respHeaders.set(
    "Content-Disposition",
    `attachment; filename="${downloadFileName}"`,
  );
  respHeaders.set("Accept-Ranges", "bytes");
  respHeaders.set("Cache-Control", "no-store, no-transform");
  if (fileSizeBytes > 0) {
    respHeaders.set("Content-Length", String(fileSizeBytes));
  }
  return respHeaders;
}

/**
 * HEAD /api/mobile/v1/app/download
 * Explicit HEAD handler for browser/DownloadManager metadata probes so probes
 * never fall through to GET or trigger OSS stream fetches / download counts.
 */
export async function HEAD() {
  const raw = loadAndroidReleaseRawConfig();
  if (!raw) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const ossKey =
    raw.apkOssKey || (raw.apkUrl ? extractOssKey(raw.apkUrl) : null);
  if (!ossKey) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return new NextResponse(null, {
    status: 200,
    headers: buildBaseDownloadHeaders(raw.latestVersionName, raw.fileSizeBytes),
  });
}

/**
 * GET /api/mobile/v1/app/download
 * 通过 ali-oss 服务端鉴权流式读取阿里云 OSS 上的最新 Android APK 并透传给客户端。
 * - 不落应用服务器磁盘，支持 Range / Content-Length；
 * - Cache-Control: no-transform 防止网关压缩篡改 APK 字节导致 SHA-256 校验失败。
 */
export async function GET(request: NextRequest) {
  try {
    const raw = loadAndroidReleaseRawConfig();
    if (!raw) {
      return NextResponse.json(
        { success: false, error: "暂无可下载的安装包" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const ossKey =
      raw.apkOssKey || (raw.apkUrl ? extractOssKey(raw.apkUrl) : null);
    if (!ossKey) {
      return NextResponse.json(
        { success: false, error: "未配置安装包 OSS 路径" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const range = request.headers.get("range") ?? undefined;
    const {
      stream,
      status,
      headers: ossHeaders,
    } = await getObjectStream(ossKey, { range });

    const respHeaders = buildBaseDownloadHeaders(
      raw.latestVersionName,
      status === 200 ? raw.fileSizeBytes : 0,
    );

    const contentLength = ossHeaders["content-length"];
    if (typeof contentLength === "string" && contentLength) {
      respHeaders.set("Content-Length", contentLength);
    }

    const contentRange = ossHeaders["content-range"];
    if (typeof contentRange === "string" && contentRange) {
      respHeaders.set("Content-Range", contentRange);
    }

    const etag = ossHeaders["etag"];
    if (typeof etag === "string" && etag) {
      respHeaders.set("ETag", etag);
    }

    // Record download synchronously before returning stream to preserve Next.js request context,
    // deduplicating concurrent/resumable chunks per (ip, versionCode) within a 60s window.
    if (shouldCountApkDownload(range)) {
      const forwardedFor = request.headers.get("x-forwarded-for");
      const rawIp = forwardedFor
        ? forwardedFor.split(",")[0].trim()
        : "127.0.0.1";
      const ip = normalizeIp(rawIp);
      const dedupKey = `${ip}|${raw.latestVersionCode}`;

      if (shouldRecordDownloadNow(dedupKey)) {
        const userAgent = (
          request.headers.get("user-agent") || "Unknown"
        ).slice(0, 300);
        const source = resolveDownloadSource({
          querySource: request.nextUrl.searchParams.get("source"),
          referer: request.headers.get("referer"),
          userAgent,
        });

        const session = await authWithMobile().catch(() => null);
        await recordConversionEvent({
          eventType: "ANDROID_APP_DOWNLOAD",
          source,
          userid: session?.user?.userid ?? null,
          metadata: {
            versionCode: raw.latestVersionCode,
            versionName: raw.latestVersionName,
            ip,
            userAgent,
            range: range ?? null,
          },
        });
      }
    }

    // 取消连接时销毁上游 OSS 流，防止句柄泄漏
    const nodeStream = stream as Readable;
    request.signal.addEventListener("abort", () => {
      if (!nodeStream.destroyed) nodeStream.destroy();
    });

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status,
      headers: respHeaders,
    });
  } catch (error) {
    console.error("[GET /api/mobile/v1/app/download] error:", error);
    return NextResponse.json(
      { success: false, error: "安装包下载失败，请稍后重试" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
