import { NextRequest } from "next/server";
import { earbenchPackService } from "@/core/toy/earbench-pack.service";
import { toyJsonResponse, toyOptionsResponse } from "@/app/api/toy/_lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS(req: NextRequest) {
  return toyOptionsResponse(req);
}

export async function GET(req: NextRequest) {
  try {
    const catalog = await earbenchPackService.getCatalog();
    if (!catalog) {
      return toyJsonResponse(
        req,
        {
          success: false,
          code: "CATALOG_UNAVAILABLE",
          error: "Dynamic pack catalog is not published yet",
        },
        404,
      );
    }

    return toyJsonResponse(req, { success: true, data: catalog }, 200, {
      "Cache-Control": "public, max-age=120",
    });
  } catch (error) {
    console.error("[GET /api/toy/earbench/catalog]", error);
    return toyJsonResponse(
      req,
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "Failed to load catalog",
      },
      500,
    );
  }
}
