import { NextRequest } from "next/server";
import { evaluateToySpeechSchema } from "@/core/toy/dto";
import { verifyBilibiliToyIdentityToken } from "@/core/toy/bilibili-identity";
import { earbenchEvalService } from "@/core/toy/earbench-eval.service";
import {
  extractToyIdentityToken,
  toyJsonResponse,
  toyOptionsResponse,
} from "@/app/api/toy/_lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return toyOptionsResponse(req);
}

export async function POST(req: NextRequest) {
  const token = extractToyIdentityToken(req);
  if (!token) {
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "TOY_AUTH_REQUIRED",
        error: "请先在 B 站登录后使用每日免费 AI 音素精评",
      },
      401,
    );
  }

  const identity = await verifyBilibiliToyIdentityToken(token);
  if (!identity) {
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INVALID_TOY_TOKEN",
        error: "B 站身份令牌无效或已过期，请刷新后重试",
      },
      401,
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = evaluateToySpeechSchema.safeParse(rawBody);
  if (!parsed.success) {
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INVALID_INPUT",
        error: parsed.error.issues[0]?.message || "Invalid evaluation payload",
      },
      400,
    );
  }

  try {
    const result = await earbenchEvalService.evaluate(
      identity.toyOpenId,
      parsed.data,
    );
    if (!result.ok) {
      const status =
        result.code === "DAILY_QUOTA_EXCEEDED" ||
        result.code === "GLOBAL_CAP_REACHED"
          ? 429
          : 503;
      return toyJsonResponse(
        req,
        {
          success: false,
          code: result.code,
          error: result.message,
          data: {
            remainingToday: result.remainingToday ?? 0,
            dailyLimit: result.dailyLimit ?? 1,
          },
        },
        status,
        { "Cache-Control": "private, no-store" },
      );
    }

    return toyJsonResponse(req, { success: true, data: result.data }, 200, {
      "Cache-Control": "private, no-store",
    });
  } catch (error) {
    console.error("[POST /api/toy/earbench/evaluate]", error);
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "语音评测服务异常，请稍后再试",
      },
      500,
    );
  }
}
