"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardCopy,
  Check,
  ReceiptText,
  RefreshCw,
  HelpCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { UserAfdianOrderDto } from "@/core/afdian/orders.core";

interface SubscribeOrdersClientProps {
  isLoggedIn: boolean;
  initialOrders: UserAfdianOrderDto[];
}

function formatLocalDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16).replace("T", " ");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "ACTIVATED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900/50";
    case "AMOUNT_MISMATCH":
    case "NO_REMARK":
    case "UNMATCHED_USER":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900/50";
    default:
      return "bg-ink-100 text-ink-600 border-ink-200 dark:bg-ink-800 dark:text-ink-300 dark:border-ink-700";
  }
}

export function SubscribeOrdersClient({
  isLoggedIn,
  initialOrders,
}: SubscribeOrdersClientProps) {
  const [orders, setOrders] = useState<UserAfdianOrderDto[]>(initialOrders);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);

  const handleRefresh = async () => {
    if (!isLoggedIn || refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch("/api/user/subscription/orders", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        toast.error(json?.error || json?.message || "订单刷新失败，请稍后重试");
        return;
      }
      setOrders(json.data?.orders ?? []);
      toast.success("订单记录已刷新");
    } catch {
      toast.error("网络连接失败，请稍后重试");
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyOrderNo = (outTradeNo: string) => {
    navigator.clipboard.writeText(outTradeNo);
    setCopiedOrderNo(outTradeNo);
    toast.success("已复制爱发电订单号");
    setTimeout(() => setCopiedOrderNo(null), 1800);
  };

  return (
    <div className="bg-ink-50 dark:bg-ink-950 min-h-screen text-ink-900 dark:text-ink-100 pb-24">
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/auth/subscribe"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-600 dark:text-ink-300 hover:text-ink-900 dark:hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
            返回我的订阅
          </Link>
          {isLoggedIn && (
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 text-xs font-bold text-ink-700 dark:text-ink-200 hover:border-accent-400 disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              {refreshing ? "刷新中…" : "刷新记录"}
            </button>
          )}
        </div>

        <div>
          <h1 className="text-2xl md:text-3xl font-bold">订单记录</h1>
          <p className="text-xs text-ink-500 dark:text-ink-400 mt-1.5">
            展示您通过爱发电渠道完成并已关联至当前账号的会员订阅订单。
          </p>
        </div>

        {!isLoggedIn ? (
          <div className="bg-accent-50 dark:bg-accent-950/20 border border-accent-200 dark:border-accent-900/30 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <h2 className="font-bold text-sm text-accent-950 dark:text-accent-200 inline-flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-accent-600 dark:text-accent-400" />
                未检测到用户登录信息
              </h2>
              <p className="text-xs text-accent-900/80 dark:text-accent-300/80">
                登录后即可查看您的爱发电订阅订单明细、入账天数与订单状态。
              </p>
            </div>
            <button
              onClick={() => {
                (
                  document.getElementById(
                    "email_check_modal_box",
                  ) as HTMLDialogElement
                )?.showModal();
              }}
              className="shrink-0 bg-accent-600 hover:bg-accent-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition active:scale-95 shadow cursor-pointer"
            >
              立即登录/注册账号
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-2xl p-10 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-ink-100 dark:bg-ink-800 flex items-center justify-center">
              <ReceiptText className="w-7 h-7 text-ink-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold">暂无爱发电订单记录</h2>
              <p className="text-xs text-ink-500 dark:text-ink-400 max-w-md mx-auto leading-relaxed">
                在爱发电完成订阅后，订单会自动同步到这里。若付款时漏填或误改了专属
                UID 导致未自动到账，可返回订阅页底部使用「自助找回付款」。
              </p>
            </div>
            <Link
              href="/auth/subscribe"
              className="inline-flex items-center justify-center bg-accent-500 hover:bg-accent-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition shadow-sm"
            >
              前往订阅方案
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order.outTradeNo}
                className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-2xl p-5 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <ReceiptText className="w-4 h-4 text-accent-500 shrink-0" />
                    <span className="font-bold text-base">
                      {order.buyQuantity > 1
                        ? `${order.planName} × ${order.buyQuantity}`
                        : order.planName}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/30 dark:text-purple-300 dark:border-purple-900/50">
                      爱发电
                    </span>
                    {order.claimedAt && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-900/50">
                        已找回
                      </span>
                    )}
                  </div>
                  <span className="text-lg font-black text-ink-900 dark:text-white shrink-0">
                    ¥{order.amountYuan}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-ink-500 dark:text-ink-400">
                    {order.daysGranted > 0
                      ? `已入账 ${order.daysGranted} 天会员`
                      : "未发放会员天数"}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${getStatusBadgeClass(order.status)}`}
                  >
                    {order.statusLabel}
                  </span>
                </div>

                <div className="pt-3 border-t border-ink-100 dark:border-ink-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-400">
                  <button
                    onClick={() => handleCopyOrderNo(order.outTradeNo)}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] hover:text-ink-700 dark:hover:text-ink-200 transition cursor-pointer text-left break-all"
                    title="点击复制爱发电商户订单号"
                  >
                    <span>订单号：{order.outTradeNo}</span>
                    {copiedOrderNo === order.outTradeNo ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <ClipboardCopy className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                  <span className="shrink-0">
                    {formatLocalDateTime(order.createAt)}
                  </span>
                </div>
              </div>
            ))}
            <p className="text-center text-xs text-ink-400 pt-2">
              — 已展示全部爱发电订单 —
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
