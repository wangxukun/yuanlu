import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { signOssHttpUrl } from "@/lib/oss";
import { chinaToday } from "@/core/utils/china-date";
import { buildRealClipAudioDeps } from "@/core/corpus/clip-audio.deps";
import { clipAudioService } from "@/core/corpus/clip-audio.service";
import { buildToyCorsHeaders } from "@/core/toy/toy-cors";
import {
  buildPoolVocabIndex,
  buildToyQuestionFromClip,
  computeDailyPoolPivot,
  selectDailySeededClips,
  selectRankedLadderClips,
  type RawToyClipCandidate,
  type ToyMode,
  type ToyPackResponse,
  type ToyQuestion,
} from "@/core/toy/toy-quiz.core";

export const runtime = "nodejs";

/** Short-term in-memory candidate pool cache (10 min, keyed by China date) */
const POOL_CACHE_TTL_MS = 10 * 60 * 1000;
const POOL_LIMIT = 240;
let poolCache: {
  date: string;
  expiresAt: number;
  items: RawToyClipCandidate[];
} | null = null;

/** Daily pack cache keyed by YYYY-MM-DD (TTL 20 min so signed OSS URLs stay fresh) */
const DAILY_PACK_TTL_MS = 20 * 60 * 1000;
let dailyPackCache: {
  date: string;
  expiresAt: number;
  payload: ToyPackResponse;
} | null = null;

/** Simple per-IP sliding window rate limiter (60 req / min) */
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 60;
const ipHits = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: NextRequest): boolean {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now >= entry.resetAt) {
    if (ipHits.size > 5000) ipHits.clear();
    ipHits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_LIMIT_MAX;
}

/**
 * Loads a daily-rotated 240-clip pool across the full public corpus using a
 * deterministic md5 hash-ring pivot (with wrap-around) keyed by China date.
 */
async function loadPublicClipPool(
  todayStr: string,
): Promise<RawToyClipCandidate[]> {
  const now = Date.now();
  if (poolCache && poolCache.date === todayStr && now < poolCache.expiresAt) {
    return poolCache.items;
  }

  const pivot = computeDailyPoolPivot(todayStr);

  const queryRange = (head: boolean, take: number) =>
    prisma.$queryRaw<RawToyClipCandidate[]>(Prisma.sql`
      SELECT
        c.clipid,
        c.episodeid,
        c."enText",
        c."zhText",
        c."wordsJson",
        c.wpm,
        c.duration,
        c."cefrLevel",
        c."coverUrl",
        c."sourceLabel",
        c."wordCount"
      FROM corpus_clips c
      JOIN episode e ON e.episodeid = c.episodeid
      WHERE e.status = 'published'
        AND (e."isExclusive" = false OR e."isExclusive" IS NULL)
        AND c.duration BETWEEN 2 AND 14
        AND c."wordCount" BETWEEN 4 AND 10
        AND c.wpm > 0 AND c.wpm <= 100
        AND c."wordsJson" IS NOT NULL
        AND c."zhText" IS NOT NULL
        AND (c."worthyScore" >= 0.45 OR c."worthyScore" IS NULL)
        AND NOT ('bleed' = ANY(c."qcFlags"))
        AND (md5(c.episodeid || ':' || c."subtitleId"::text) COLLATE "C")
          ${head ? Prisma.sql`<` : Prisma.sql`>=`} ${pivot}::text COLLATE "C"
      ORDER BY md5(c.episodeid || ':' || c."subtitleId"::text) COLLATE "C", c.clipid
      LIMIT ${take}
    `);

  const tail = await queryRange(false, POOL_LIMIT);
  const rows =
    tail.length === POOL_LIMIT
      ? tail
      : tail.concat(await queryRange(true, POOL_LIMIT - tail.length));

  poolCache = {
    date: todayStr,
    expiresAt: now + POOL_CACHE_TTL_MS,
    items: rows,
  };
  return rows;
}

async function hydrateToyQuestions(
  selected: RawToyClipCandidate[],
  pool: RawToyClipCandidate[],
  seed: string,
): Promise<ToyQuestion[]> {
  const deps = buildRealClipAudioDeps();
  const vocabIndex = buildPoolVocabIndex(pool);
  const questions: ToyQuestion[] = [];

  for (const clip of selected) {
    const audioRes = await clipAudioService.ensureClipAudio(clip.clipid, deps);
    if (!audioRes.ok) continue;

    let signedCover: string | null = null;
    if (clip.coverUrl) {
      try {
        signedCover = await signOssHttpUrl(clip.coverUrl, 3600);
      } catch {
        signedCover = null;
      }
    }

    questions.push(
      buildToyQuestionFromClip({
        clip,
        stageIndex: questions.length,
        audioUrl: audioRes.url,
        duration: audioRes.duration,
        clipOffset: audioRes.clipOffset,
        coverUrl: signedCover,
        seed,
        vocabIndex,
        meaningPool: pool,
      }),
    );
  }

  return questions;
}

export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");
  return new NextResponse(null, {
    status: 204,
    headers: buildToyCorsHeaders(origin),
  });
}

/**
 * GET /api/toy/pack?mode=rank|daily
 * Public read-only endpoint for Bilibili Toy (toy-A) with whitelist CORS.
 */
export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");
  const corsHeaders = buildToyCorsHeaders(origin, {
    "Cache-Control": "public, max-age=60, s-maxage=60",
  });

  if (!checkRateLimit(req)) {
    return NextResponse.json(
      { success: false, error: "RATE_LIMITED" },
      { status: 429, headers: corsHeaders },
    );
  }

  const rawMode = req.nextUrl.searchParams.get("mode");
  const mode: ToyMode = rawMode === "daily" ? "daily" : "rank";
  const todayStr = chinaToday().toISOString().slice(0, 10);

  try {
    if (mode === "daily" && dailyPackCache) {
      if (
        dailyPackCache.date === todayStr &&
        Date.now() < dailyPackCache.expiresAt
      ) {
        return NextResponse.json(
          { success: true, data: dailyPackCache.payload },
          { status: 200, headers: corsHeaders },
        );
      }
    }

    const pool = await loadPublicClipPool(todayStr);
    if (pool.length === 0) {
      return NextResponse.json(
        { success: false, error: "NO_PUBLIC_CLIPS" },
        { status: 503, headers: corsHeaders },
      );
    }

    const seed =
      mode === "daily"
        ? `daily-${todayStr}`
        : `rank-${todayStr}-${Math.floor(Date.now() / (5 * 60 * 1000))}-${Math.floor(Math.random() * 10000)}`;

    const selected =
      mode === "daily"
        ? selectDailySeededClips(pool, todayStr, 5)
        : selectRankedLadderClips(pool, seed);

    const questions = await hydrateToyQuestions(selected, pool, seed);
    if (questions.length === 0) {
      return NextResponse.json(
        { success: false, error: "AUDIO_UNAVAILABLE" },
        { status: 503, headers: corsHeaders },
      );
    }

    const payload: ToyPackResponse = {
      packId: mode === "daily" ? `daily-${todayStr}` : `rank-${Date.now()}`,
      mode,
      date: todayStr,
      source: "live",
      questions,
    };

    if (mode === "daily") {
      dailyPackCache = {
        date: todayStr,
        expiresAt: Date.now() + DAILY_PACK_TTL_MS,
        payload,
      };
    }

    return NextResponse.json(
      { success: true, data: payload },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    console.error("[GET /api/toy/pack]", error);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR" },
      { status: 500, headers: corsHeaders },
    );
  }
}
