import { NextRequest } from "next/server";
import { reportCodePayloadSchema } from "@/core/toy/dto";
import { verifyBilibiliToyIdentityToken } from "@/core/toy/bilibili-identity";
import { toyReportClaimService } from "@/core/toy/report-claim.service";
import {
  buildGuestFingerprint,
  extractToyIdentityToken,
  toyJsonResponse,
  toyOptionsResponse,
} from "@/app/api/toy/_lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return toyOptionsResponse(req);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  const parsed = reportCodePayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INVALID_PAYLOAD",
        error: parsed.error.issues[0]?.message || "Invalid report payload",
      },
      400,
    );
  }

  let ownerKey: string;
  const token = extractToyIdentityToken(req);
  if (token) {
    const identity = await verifyBilibiliToyIdentityToken(token);
    ownerKey = identity ? identity.toyOpenId : buildGuestFingerprint(req);
  } else {
    ownerKey = buildGuestFingerprint(req);
  }

  try {
    const result = await toyReportClaimService.issueCode(ownerKey, parsed.data);
    if (!result.ok) {
      const status = result.code === "TOO_MANY_CODES" ? 429 : 500;
      return toyJsonResponse(
        req,
        { success: false, code: result.code, error: result.message },
        status,
        { "Cache-Control": "private, no-store" },
      );
    }

    return toyJsonResponse(
      req,
      {
        success: true,
        data: {
          code: result.code,
          formattedCode: result.formattedCode,
          expiresAt: result.expiresAt,
        },
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  } catch (error) {
    console.error("[POST /api/toy/earbench/report-code]", error);
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "生成档案码失败，请稍后重试",
      },
      500,
    );
  }
}
