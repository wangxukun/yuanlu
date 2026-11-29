import { NextRequest, NextResponse } from "next/server";
import { generateSignatureUrl, signOssHttpUrl } from "@/lib/oss";
import {
  loadAndroidReleaseRawConfig,
  resolveAndroidReleaseResponse,
} from "@/lib/android-release";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/v1/app/version?platform=android&currentVersionCode=1
 * 公开版本检查接口（未登录游客冷启动亦可调用）。
 * 发布包存放于阿里云 OSS，私有桶由服务端现签 1 小时有效 HTTPS 下载链接返回。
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
    const data = await resolveAndroidReleaseResponse(raw, {
      signOssKey: (key, ttl) => generateSignatureUrl(key, ttl),
      signOssUrl: (url, ttl) => signOssHttpUrl(url, ttl),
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
