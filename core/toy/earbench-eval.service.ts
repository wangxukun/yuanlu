import prisma from "@/lib/prisma";
import { chinaToday } from "@/core/utils/china-date";
import {
  callYoudaoISE,
  type EvaluateSpeechResult,
} from "@/core/speech/speech-evaluate.service";
import type { EvaluateToySpeechInput } from "./dto";

const BASE_DAILY_LIMIT = 1;
const CHARGE_BONUS_DAILY_LIMIT = 2;
const DEFAULT_GLOBAL_DAILY_CAP = 500;

export interface ToySpeechWordDetail {
  word: string;
  score: number;
  phonemes?: Array<{ phoneme: string; score: number }>;
}

export interface ToySpeechEvalOutput {
  overallScore: number;
  accuracyScore: number;
  fluencyScore: number;
  integrityScore: number;
  speed: number;
  words: ToySpeechWordDetail[];
  remainingToday: number;
  dailyLimit: number;
}

export type ToySpeechEvalServiceResult =
  | { ok: true; data: ToySpeechEvalOutput }
  | {
      ok: false;
      code:
        | "DAILY_QUOTA_EXCEEDED"
        | "GLOBAL_CAP_REACHED"
        | "EVAL_FAILED"
        | "SERVICE_UNAVAILABLE";
      message: string;
      remainingToday?: number;
      dailyLimit?: number;
    };

export interface EarBenchEvalDeps {
  callYoudao?: (
    audioBase64: string,
    text: string,
    rate?: number,
  ) => Promise<EvaluateSpeechResult>;
  globalDailyCap?: number;
  todayFn?: () => Date;
}

function getGlobalCap(override?: number): number {
  if (typeof override === "number" && override > 0) return override;
  const envVal = Number(process.env.TOY_YOUDAO_DAILY_CAP);
  return Number.isFinite(envVal) && envVal > 0
    ? Math.floor(envVal)
    : DEFAULT_GLOBAL_DAILY_CAP;
}

function extractWordDetails(details: unknown): ToySpeechWordDetail[] {
  const rawWords = (details as { words?: unknown[] } | null)?.words;
  if (!Array.isArray(rawWords)) return [];

  return rawWords.slice(0, 60).map((item) => {
    const w = item as {
      word?: string;
      pronunciation?: number;
      phonemes?: Array<{ phoneme?: string; pronunciation?: number }>;
    };
    const phonemes = Array.isArray(w.phonemes)
      ? w.phonemes
          .filter((p) => typeof p.phoneme === "string")
          .map((p) => ({
            phoneme: p.phoneme!,
            score: Math.round(Number(p.pronunciation ?? 0)),
          }))
      : undefined;

    return {
      word: String(w.word ?? ""),
      score: Math.round(Number(w.pronunciation ?? 0)),
      ...(phonemes && phonemes.length > 0 ? { phonemes } : {}),
    };
  });
}

export const earbenchEvalService = {
  /**
   * Runs 1/day (2/day with monthly charge bonus) Youdao phoneme evaluation for
   * a verified Bilibili Toy player, guarded by both per-user and global daily caps.
   */
  async evaluate(
    toyOpenId: string,
    input: EvaluateToySpeechInput,
    deps: EarBenchEvalDeps = {},
  ): Promise<ToySpeechEvalServiceResult> {
    const today = (deps.todayFn ?? chinaToday)();
    const dailyLimit = input.chargeBonus
      ? CHARGE_BONUS_DAILY_LIMIT
      : BASE_DAILY_LIMIT;
    const globalCap = getGlobalCap(deps.globalDailyCap);
    const youdaoFn = deps.callYoudao ?? callYoudaoISE;

    // Atomically reserve a quota slot before invoking the paid upstream API.
    const reservation = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`toy_eval:${toyOpenId}`}))`;

      const globalAgg = await tx.toy_speech_usage.aggregate({
        where: { day: today },
        _sum: { count: true },
      });
      const globalUsed = globalAgg._sum.count ?? 0;
      if (globalUsed >= globalCap) {
        return {
          allowed: false as const,
          reason: "GLOBAL_CAP_REACHED" as const,
          used: 0,
        };
      }

      const existing = await tx.toy_speech_usage.findUnique({
        where: { toyOpenId_day: { toyOpenId, day: today } },
        select: { count: true },
      });
      const currentUsed = existing?.count ?? 0;
      if (currentUsed >= dailyLimit) {
        return {
          allowed: false as const,
          reason: "DAILY_QUOTA_EXCEEDED" as const,
          used: currentUsed,
        };
      }

      const updated = await tx.toy_speech_usage.upsert({
        where: { toyOpenId_day: { toyOpenId, day: today } },
        create: { toyOpenId, day: today, count: 1 },
        update: { count: { increment: 1 } },
        select: { count: true },
      });

      return { allowed: true as const, used: updated.count };
    });

    if (!reservation.allowed) {
      if (reservation.reason === "GLOBAL_CAP_REACHED") {
        return {
          ok: false,
          code: "GLOBAL_CAP_REACHED",
          message:
            "今日 Toy 端 AI 音素精评全站免费额度已满，可继续无限次使用前端声纹跟读，或前往远路播客小程序/App 体验",
          remainingToday: 0,
          dailyLimit,
        };
      }
      return {
        ok: false,
        code: "DAILY_QUOTA_EXCEEDED",
        message:
          "今日免费 AI 音素精评次数已用完；你仍可无限次使用免费声纹跟读，或在远路播客小程序/App 享每日 5+1 次免费评测",
        remainingToday: 0,
        dailyLimit,
      };
    }

    const upstream = await youdaoFn(
      input.audioBase64,
      input.targetText,
      input.rate,
    );

    if (!upstream.success || !upstream.details) {
      // Refund the reserved slot if upstream evaluation fails.
      await prisma.toy_speech_usage
        .updateMany({
          where: { toyOpenId, day: today, count: { gt: 0 } },
          data: { count: { decrement: 1 } },
        })
        .catch(() => {});

      return {
        ok: false,
        code:
          upstream.error === "Service configuration error"
            ? "SERVICE_UNAVAILABLE"
            : "EVAL_FAILED",
        message: upstream.error || "语音评测暂时不可用，请稍后重试",
        remainingToday: Math.max(0, dailyLimit - (reservation.used - 1)),
        dailyLimit,
      };
    }

    const d = upstream.details as Record<string, unknown>;
    const overallScore = Math.round(Number(d.overall ?? upstream.score ?? 0));
    const accuracyScore = Math.round(Number(d.pronunciation ?? overallScore));
    const fluencyScore = Math.round(Number(d.fluency ?? overallScore));
    const integrityScore = Math.round(Number(d.integrity ?? overallScore));
    const speed = Math.round(Number(d.speed ?? 0));

    return {
      ok: true,
      data: {
        overallScore,
        accuracyScore,
        fluencyScore,
        integrityScore,
        speed,
        words: extractWordDetails(d),
        remainingToday: Math.max(0, dailyLimit - reservation.used),
        dailyLimit,
      },
    };
  },
};
