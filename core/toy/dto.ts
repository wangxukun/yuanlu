import { z } from "zod";

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type ToyCefrLevel = (typeof CEFR_LEVELS)[number];

export const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const CLAIM_CODE_PATTERN = /^[A-Z0-9]{6,10}$/;

export const radarScoresSchema = z.object({
  speed: z.number().min(0).max(100),
  liaison: z.number().min(0).max(100),
  ukAccent: z.number().min(0).max(100),
  usAccent: z.number().min(0).max(100),
  context: z.number().min(0).max(100),
});

export const reportCodePayloadSchema = z.object({
  cefr: z.enum(CEFR_LEVELS),
  cefrLabel: z.string().trim().min(1).max(60),
  maxWpm: z.number().int().min(60).max(300),
  compositeScore: z.number().int().min(0).max(100),
  titleBadge: z.string().trim().min(1).max(80),
  roastLine: z.string().trim().max(200).optional(),
  radar: radarScoresSchema,
  weakLiaisons: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  recommendedEpisodeIds: z
    .array(z.string().trim().min(1).max(64))
    .max(8)
    .default([]),
  savedClipIds: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  shadowScore: z.number().int().min(0).max(100).optional(),
});

export type ToyReportCodePayload = z.infer<typeof reportCodePayloadSchema>;

export const evaluateToySpeechSchema = z.object({
  audioBase64: z
    .string()
    .min(100)
    .max(3_200_000, "Audio payload exceeds maximum allowed size"),
  targetText: z.string().trim().min(2).max(400),
  rate: z.number().int().min(8000).max(48000).optional().default(16000),
  /** Optional flag indicating client verified 6 RMB monthly charge bonus. */
  chargeBonus: z.boolean().optional().default(false),
});

export type EvaluateToySpeechInput = z.infer<typeof evaluateToySpeechSchema>;

export const claimCodeInputSchema = z.object({
  code: z.string().trim().min(4).max(16),
});

export interface ToyPackClipRaw {
  id: string;
  episodeId: string;
  subtitleId: number;
  episodeTitle: string;
  podcastTitle: string;
  accent: "uk" | "us" | "intl";
  cefr: ToyCefrLevel;
  tier: number;
  wpm: number;
  durationMs: number;
  audioKey: string;
  audioUrl?: string;
  nativePeaks: number[];
  enText: string;
  zhText: string;
  words: Array<[string, number, number]>;
  liaisons: Array<{
    startIdx: number;
    endIdx: number;
    text: string;
    durationMs: number;
    tip: string;
  }>;
  phonemeTags: string[];
  question: Record<string, unknown>;
  bvid?: string;
}

export interface ToyPackRaw {
  id: string;
  category: "daily" | "video" | "exam" | "scene";
  title: string;
  subtitle: string;
  badge?: string;
  date?: string;
  bvid?: string;
  cefrRange: string;
  clipCount: number;
  requiresCharge?: boolean;
  generatedAt: string;
  clips: ToyPackClipRaw[];
}

export interface ToyCatalogRaw {
  version: string;
  updatedAt: string;
  latestDailyDate: string;
  dailyPacks: Array<Omit<ToyPackRaw, "clips" | "generatedAt">>;
  videoPacks: Array<Omit<ToyPackRaw, "clips" | "generatedAt">>;
  examPacks: Array<Omit<ToyPackRaw, "clips" | "generatedAt">>;
  scenePacks: Array<Omit<ToyPackRaw, "clips" | "generatedAt">>;
}

/**
 * Normalizes user-entered claim codes ("yl-7k3m" -> "YL7K3M").
 */
export function normalizeClaimCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Formats normalized claim codes for display ("YL7K3M" -> "YL-7K3M").
 */
export function formatClaimCode(code: string): string {
  const clean = normalizeClaimCode(code);
  if (clean.length === 6 && clean.startsWith("YL")) {
    return `${clean.slice(0, 2)}-${clean.slice(2)}`;
  }
  return clean;
}
