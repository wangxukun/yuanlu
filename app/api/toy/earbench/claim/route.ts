import { NextRequest, NextResponse } from "next/server";
import { authWithMobile, requireAuth } from "@/core/auth/guard";
import { claimCodeInputSchema } from "@/core/toy/dto";
import { toyReportClaimService } from "@/core/toy/report-claim.service";

export const dynamic = "force-dynamic";

/**
 * Public preview of a 6-char Toy diagnostic report code (optional session).
 */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")?.trim() || "";
  if (!code) {
    return NextResponse.json(
      { success: false, code: "MISSING_CODE", error: "请输入 6 位学习档案码" },
      { status: 400 },
    );
  }

  try {
    const session = await authWithMobile();
    const result = await toyReportClaimService.previewCode(
      code,
      session?.user?.userid ?? null,
    );
    if (!result.ok) {
      const status =
        result.code === "INVALID_CODE"
          ? 400
          : result.code === "CODE_NOT_FOUND"
            ? 404
            : 410;
      return NextResponse.json(
        { success: false, code: result.code, error: result.message },
        { status },
      );
    }

    return NextResponse.json(
      { success: true, data: result.data },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[GET /api/toy/earbench/claim]", error);
    return NextResponse.json(
      { success: false, code: "INTERNAL_ERROR", error: "查询档案码失败" },
      { status: 500 },
    );
  }
}

/**
 * Claims a 6-char Toy report code into the authenticated Yuanlu user's account.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const rawBody = await req.json().catch(() => null);
  const parsed = claimCodeInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        code: "INVALID_CODE",
        error: "请输入有效的 6 位档案码",
      },
      { status: 400 },
    );
  }

  try {
    const result = await toyReportClaimService.claimCode(
      auth.session.user.userid,
      parsed.data.code,
    );
    if (!result.ok) {
      const status =
        result.code === "INVALID_CODE"
          ? 400
          : result.code === "CODE_NOT_FOUND"
            ? 404
            : result.code === "ALREADY_CLAIMED"
              ? 409
              : 410;
      return NextResponse.json(
        { success: false, code: result.code, error: result.message },
        { status },
      );
    }

    return NextResponse.json(
      { success: true, data: result },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[POST /api/toy/earbench/claim]", error);
    return NextResponse.json(
      { success: false, code: "INTERNAL_ERROR", error: "认领学习档案失败" },
      { status: 500 },
    );
  }
}
