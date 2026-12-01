import { NextRequest, NextResponse } from "next/server";
import { generateSignatureUrl, signOssHttpUrl } from "@/lib/oss";
import {
  loadAndroidReleaseRawConfig,
  resolveAndroidReleaseResponse,
  resolvePublicOrigin,
} from "@/lib/android-release";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/v1/app/version?platform=android&currentVersionCode=1
 * 公开版本检查接口（未登录游客冷启动亦可调用）。
 * OSS 托管的 APK 通过同域流式下载接口 `/api/mobile/v1/app/download` 分发，
 * 复用站点现有 HTTPS 网关，规避阿里云 OSS 默认公网域名对 .apk 的 400 限制。
 */
export async function GET(request: NextRequest) {
  const platform = (request.nextUrl.searchParams.get("platform") || "android")
    .trim()
    .toLowerCase();

  if (platform !== "android") {
    return NextResponse.json(
      { success: false, error: `暂不支持的平台: ${platform}` },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const raw = loadAndroidReleaseRawConfig();
    const downloadBaseUrl = resolvePublicOrigin(
      (name) => request.headers.get(name),
      request.nextUrl.origin,
    );
    const data = await resolveAndroidReleaseResponse(raw, {
      signOssKey: (key, ttl) => generateSignatureUrl(key, ttl),
      signOssUrl: (url, ttl) => signOssHttpUrl(url, ttl),
      downloadBaseUrl,
      downloadSource: "in_app",
      ttlSeconds: 3600,
    });

    return NextResponse.json(
      { success: true, data },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[GET /api/mobile/v1/app/version] error:", error);
    return NextResponse.json(
      { success: false, error: "获取版本信息失败" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
