import { NextRequest } from "next/server";
import { earbenchPackService } from "@/core/toy/earbench-pack.service";
import { toyJsonResponse, toyOptionsResponse } from "@/app/api/toy/_lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return toyOptionsResponse(req);
}

export async function GET(req: NextRequest) {
  const packId = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!packId) {
    return toyJsonResponse(
      req,
      { success: false, code: "MISSING_PACK_ID", error: "Missing pack id" },
      400,
    );
  }

  try {
    const result = await earbenchPackService.getSignedPack(packId);
    if (!result.ok) {
      const status = result.code === "INVALID_PACK_ID" ? 400 : 404;
      return toyJsonResponse(
        req,
        { success: false, code: result.code, error: result.message },
        status,
      );
    }

    return toyJsonResponse(req, { success: true, data: result.pack }, 200, {
      "Cache-Control": "private, max-age=60",
    });
  } catch (error) {
    console.error("[GET /api/toy/earbench/pack]", error);
    return toyJsonResponse(
      req,
      { success: false, code: "INTERNAL_ERROR", error: "Failed to load pack" },
      500,
    );
  }
}
