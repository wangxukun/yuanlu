import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAuth } from "@/core/auth/guard";
import {
  AFDIAN_USER_ORDER_TAKE,
  toUserAfdianOrderDto,
} from "@/core/afdian/orders.core";

/**
 * GET /api/user/subscription/orders — 当前用户的爱发电渠道订单记录
 * 同时服务于 Web（/auth/subscribe/orders）与 Android 端（Bearer JWT）。
 */
export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) {
    return guard.response;
  }

  const orders = await prisma.afdianOrder.findMany({
    where: { userid: guard.session.user.userid! },
    orderBy: { createAt: "desc" },
    take: AFDIAN_USER_ORDER_TAKE,
    select: {
      outTradeNo: true,
      planId: true,
      amount: true,
      daysGranted: true,
      status: true,
      createAt: true,
      claimedAt: true,
    },
  });

  return NextResponse.json({
    success: true,
    data: { orders: orders.map(toUserAfdianOrderDto) },
  });
}
