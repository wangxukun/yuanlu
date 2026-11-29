import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import {
  AFDIAN_USER_ORDER_TAKE,
  toUserAfdianOrderDto,
  type UserAfdianOrderDto,
} from "@/core/afdian/orders.core";
import { SubscribeOrdersClient } from "./orders-client";

export const metadata = {
  title: "订单记录 - 远路播客",
};

export default async function SubscribeOrdersPage() {
  const session = await auth();
  let initialOrders: UserAfdianOrderDto[] = [];

  if (session?.user?.userid) {
    const rows = await prisma.afdianOrder.findMany({
      where: { userid: session.user.userid },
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
    initialOrders = rows.map(toUserAfdianOrderDto);
  }

  return (
    <SubscribeOrdersClient
      isLoggedIn={!!session?.user?.userid}
      initialOrders={initialOrders}
    />
  );
}
