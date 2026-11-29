import { AFDIAN_PLANS, resolvePlanGrant } from "@/lib/afdian-plans";

/** C 端单次拉取爱发电订单上限 */
export const AFDIAN_USER_ORDER_TAKE = 100;

export const AFDIAN_PLAN_LABELS: Record<string, string> = {
  WEEKLY: "周度会员",
  MONTHLY: "月度会员",
  QUARTERLY: "季度会员",
  YEARLY: "年度会员",
};

export const AFDIAN_STATUS_LABELS: Record<string, string> = {
  ACTIVATED: "已完成",
  AMOUNT_MISMATCH: "金额不符",
  NON_PLAN_SPONSOR: "非套餐赞助",
  NO_REMARK: "待认领",
  UNMATCHED_USER: "待认领",
  REFUNDED: "已退款",
};

export interface UserAfdianOrderRow {
  outTradeNo: string;
  planId: string | null;
  amount: number | { toNumber(): number };
  daysGranted: number;
  status: string;
  createAt: Date | string;
  claimedAt?: Date | string | null;
}

export interface UserAfdianOrderDto {
  outTradeNo: string;
  planKey: string;
  planName: string;
  buyQuantity: number;
  amountYuan: string;
  daysGranted: number;
  status: string;
  statusLabel: string;
  channel: "AFDIAN";
  createAt: string;
  claimedAt: string | null;
}

export function toUserAfdianOrderDto(
  row: UserAfdianOrderRow,
): UserAfdianOrderDto {
  const amountNum =
    typeof row.amount === "number" ? row.amount : row.amount.toNumber();
  const safeAmount = Number.isFinite(amountNum) ? amountNum : 0;
  const grant = resolvePlanGrant(row.planId, safeAmount);

  const planKey = grant.planKey ?? "SPONSOR";
  const planName = grant.planKey
    ? (AFDIAN_PLAN_LABELS[grant.planKey] ?? grant.planKey)
    : "爱发电赞助";

  let buyQuantity = 1;
  if (grant.planKey) {
    const plan = AFDIAN_PLANS.find((p) => p.key === grant.planKey);
    if (plan && plan.price > 0) {
      const ratio = safeAmount / plan.price;
      if (
        Number.isFinite(ratio) &&
        ratio >= 1 &&
        Math.abs(ratio - Math.round(ratio)) < 1e-9
      ) {
        buyQuantity = Math.round(ratio);
      }
    }
  }

  return {
    outTradeNo: row.outTradeNo,
    planKey,
    planName,
    buyQuantity,
    amountYuan: safeAmount.toFixed(2),
    daysGranted: row.daysGranted,
    status: row.status,
    statusLabel: AFDIAN_STATUS_LABELS[row.status] ?? row.status,
    channel: "AFDIAN",
    createAt:
      row.createAt instanceof Date
        ? row.createAt.toISOString()
        : String(row.createAt),
    claimedAt:
      row.claimedAt == null
        ? null
        : row.claimedAt instanceof Date
          ? row.claimedAt.toISOString()
          : String(row.claimedAt),
  };
}
