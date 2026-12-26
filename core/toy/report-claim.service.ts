import crypto from "crypto";
import prisma from "@/lib/prisma";
import { isPremiumUser } from "@/core/auth/guard";
import { FREE_PATH_LIMIT, FREE_SENTENCE_LIMIT } from "@/lib/quota";
import {
  CLAIM_CODE_PATTERN,
  formatClaimCode,
  normalizeClaimCode,
  type ToyCefrLevel,
  type ToyReportCodePayload,
} from "./dto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_TTL_DAYS = 30;
const MAX_CODES_PER_DAY_PER_PLAYER = 10;

function generateRawCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `YL${suffix}`;
}

function mapCefrToLearnLevel(cefr: ToyCefrLevel): string {
  if (cefr === "A1" || cefr === "A2") return "Beginner";
  if (cefr === "B1" || cefr === "B2") return "Intermediate";
  return "Advanced";
}

export interface IssueCodeResult {
  ok: true;
  code: string;
  formattedCode: string;
  expiresAt: string;
}

export interface PreviewClaimEpisode {
  episodeid: string;
  title: string;
  podcastTitle: string;
  difficulty: string | null;
  duration: number;
}

export interface PreviewClaimResult {
  code: string;
  formattedCode: string;
  payload: ToyReportCodePayload;
  alreadyClaimed: boolean;
  claimedByCurrentUser: boolean;
  expiresAt: string;
  episodes: PreviewClaimEpisode[];
  savedClipsCount: number;
}

export interface ClaimExecutionResult {
  ok: true;
  alreadyClaimed: boolean;
  pathId: number | null;
  pathName: string | null;
  importedSentencesCount: number;
  updatedLearnLevel: string | null;
  quotaNote?: string;
}

export const toyReportClaimService = {
  async issueCode(
    toyOpenId: string,
    payload: ToyReportCodePayload,
  ): Promise<IssueCodeResult | { ok: false; code: string; message: string }> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await prisma.toy_report_code.count({
      where: { toyOpenId, createdAt: { gte: since } },
    });
    if (recentCount >= MAX_CODES_PER_DAY_PER_PLAYER) {
      return {
        ok: false,
        code: "TOO_MANY_CODES",
        message: "今日生成档案码次数过多，请直接使用已生成的档案码",
      };
    }

    const expiresAt = new Date(
      Date.now() + CODE_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    for (let attempt = 0; attempt < 6; attempt++) {
      const code = generateRawCode();
      try {
        await prisma.toy_report_code.create({
          data: {
            code,
            toyOpenId,
            payloadJson: payload as unknown as object,
            expiresAt,
          },
        });
        return {
          ok: true,
          code,
          formattedCode: formatClaimCode(code),
          expiresAt: expiresAt.toISOString(),
        };
      } catch (err) {
        const prismaCode = (err as { code?: string } | null)?.code;
        if (prismaCode === "P2002") continue; // Rare collision: retry.
        throw err;
      }
    }

    return {
      ok: false,
      code: "CODE_GENERATION_FAILED",
      message: "生成档案码失败，请稍后重试",
    };
  },

  async previewCode(
    rawCode: string,
    viewerUserId?: string | null,
  ): Promise<
    | { ok: true; data: PreviewClaimResult }
    | { ok: false; code: string; message: string }
  > {
    const code = normalizeClaimCode(rawCode);
    if (!CLAIM_CODE_PATTERN.test(code)) {
      return {
        ok: false,
        code: "INVALID_CODE",
        message: "档案码格式不正确，请输入 6 位编码（如 YL-7K3M）",
      };
    }

    const record = await prisma.toy_report_code.findUnique({
      where: { code },
    });
    if (!record) {
      return {
        ok: false,
        code: "CODE_NOT_FOUND",
        message: "未找到该学习档案码，请核对是否输入有误",
      };
    }
    if (record.expiresAt < new Date()) {
      return {
        ok: false,
        code: "CODE_EXPIRED",
        message: "该学习档案码已过期（有效期 30 天），可在 B 站 Toy 重新生成",
      };
    }

    const payload = record.payloadJson as unknown as ToyReportCodePayload;
    const episodeIds = Array.isArray(payload.recommendedEpisodeIds)
      ? payload.recommendedEpisodeIds.slice(0, 6)
      : [];

    const episodesRaw =
      episodeIds.length > 0
        ? await prisma.episode.findMany({
            where: { episodeid: { in: episodeIds }, status: "published" },
            select: {
              episodeid: true,
              title: true,
              difficulty: true,
              duration: true,
              podcast: { select: { title: true } },
            },
          })
        : [];

    const episodes: PreviewClaimEpisode[] = episodesRaw.map((ep) => ({
      episodeid: ep.episodeid,
      title: ep.title,
      podcastTitle: ep.podcast?.title || "远路播客",
      difficulty: ep.difficulty,
      duration: ep.duration,
    }));

    return {
      ok: true,
      data: {
        code: record.code,
        formattedCode: formatClaimCode(record.code),
        payload,
        alreadyClaimed: Boolean(record.claimedByUserId),
        claimedByCurrentUser:
          Boolean(viewerUserId) && record.claimedByUserId === viewerUserId,
        expiresAt: record.expiresAt.toISOString(),
        episodes,
        savedClipsCount: Array.isArray(payload.savedClipIds)
          ? payload.savedClipIds.length
          : 0,
      },
    };
  },

  async claimCode(
    userId: string,
    rawCode: string,
  ): Promise<
    ClaimExecutionResult | { ok: false; code: string; message: string }
  > {
    const code = normalizeClaimCode(rawCode);
    if (!CLAIM_CODE_PATTERN.test(code)) {
      return {
        ok: false,
        code: "INVALID_CODE",
        message: "档案码格式不正确，请输入 6 位编码（如 YL-7K3M）",
      };
    }

    const user = await prisma.user.findUnique({
      where: { userid: userId },
      select: { role: true },
    });
    const premium = await isPremiumUser({ role: user?.role, userid: userId });

    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`toy_claim:${code}`}))`;

      const record = await tx.toy_report_code.findUnique({
        where: { code },
      });
      if (!record) {
        return {
          ok: false as const,
          code: "CODE_NOT_FOUND",
          message: "未找到该学习档案码",
        };
      }
      if (record.expiresAt < new Date()) {
        return {
          ok: false as const,
          code: "CODE_EXPIRED",
          message: "该学习档案码已过期",
        };
      }
      if (record.claimedByUserId && record.claimedByUserId !== userId) {
        return {
          ok: false as const,
          code: "ALREADY_CLAIMED",
          message: "该学习档案码已被其他账号认领",
        };
      }
      if (record.claimedByUserId === userId) {
        const existingPath = await tx.learning_paths.findFirst({
          where: {
            userid: userId,
            pathName: { startsWith: "B站听力体检修补清单" },
          },
          orderBy: { creationAt: "desc" },
          select: { pathid: true, pathName: true },
        });
        return {
          ok: true as const,
          alreadyClaimed: true,
          pathId: existingPath?.pathid ?? null,
          pathName: existingPath?.pathName ?? null,
          importedSentencesCount: 0,
          updatedLearnLevel: null,
        };
      }

      const payload = record.payloadJson as unknown as ToyReportCodePayload;
      const quotaNotes: string[] = [];

      // 1. Update user_profile.learnLevel only if unset.
      const derivedLevel = mapCefrToLearnLevel(payload.cefr);
      let updatedLearnLevel: string | null = null;
      const profile = await tx.user_profile.findUnique({
        where: { userid: userId },
        select: { learnLevel: true },
      });
      if (!profile) {
        await tx.user_profile.create({
          data: { userid: userId, learnLevel: derivedLevel },
        });
        updatedLearnLevel = derivedLevel;
      } else if (!profile.learnLevel) {
        await tx.user_profile.update({
          where: { userid: userId },
          data: { learnLevel: derivedLevel },
        });
        updatedLearnLevel = derivedLevel;
      }

      // 2. Import saved clips from Toy into SavedSentence (respecting free cap).
      let importedSentencesCount = 0;
      const savedClipIds = Array.isArray(payload.savedClipIds)
        ? payload.savedClipIds.slice(0, 10)
        : [];

      if (savedClipIds.length > 0) {
        const clips = await tx.corpus_clips.findMany({
          where: { clipid: { in: savedClipIds } },
          select: {
            clipid: true,
            episodeid: true,
            subtitleId: true,
            startTime: true,
            endTime: true,
            enText: true,
            zhText: true,
          },
        });

        // Verify referenced episodes exist to satisfy SavedSentence FK.
        const epIds = Array.from(new Set(clips.map((c) => c.episodeid)));
        const validEps = await tx.episode.findMany({
          where: { episodeid: { in: epIds }, status: "published" },
          select: { episodeid: true },
        });
        const validEpSet = new Set(validEps.map((e) => e.episodeid));
        const validClips = clips.filter((c) => validEpSet.has(c.episodeid));

        const currentSentCount = await tx.savedSentence.count({
          where: { userid: userId },
        });
        const remainingSentSlots = premium
          ? validClips.length
          : Math.max(0, FREE_SENTENCE_LIMIT - currentSentCount);

        const toInsert = validClips.slice(0, remainingSentSlots);
        if (toInsert.length < validClips.length) {
          quotaNotes.push("部分收藏句因免费句子本容量上限未导入");
        }
        if (toInsert.length > 0) {
          const created = await tx.savedSentence.createMany({
            data: toInsert.map((c) => ({
              userid: userId,
              episodeid: c.episodeid,
              subtitleId: c.subtitleId,
              startTime: c.startTime,
              endTime: c.endTime,
              enText: c.enText,
              zhText: c.zhText,
              tags: ["B站听力体检"],
            })),
            skipDuplicates: true,
          });
          importedSentencesCount = created.count;
        }
      }

      // 3. Create tailored learning path with recommended episodes (respecting free path limit).
      let pathId: number | null = null;
      let pathName: string | null = null;
      const recEpisodeIds = Array.isArray(payload.recommendedEpisodeIds)
        ? payload.recommendedEpisodeIds.slice(0, 6)
        : [];

      const validRecEps =
        recEpisodeIds.length > 0
          ? await tx.episode.findMany({
              where: { episodeid: { in: recEpisodeIds }, status: "published" },
              select: { episodeid: true },
            })
          : [];

      if (validRecEps.length > 0) {
        const currentPathCount = await tx.learning_paths.count({
          where: { userid: userId },
        });
        if (premium || currentPathCount < FREE_PATH_LIMIT) {
          pathName = `B站听力体检修补清单 · ${payload.cefr} (${payload.maxWpm} WPM)`;
          const createdPath = await tx.learning_paths.create({
            data: {
              userid: userId,
              pathName,
              description: `来自 B 站 EarBench 听力体检：${payload.titleBadge}。重点修补：${payload.weakLiaisons.join("、") || "连读弱读与常速语流"}。`,
              isPublic: false,
            },
            select: { pathid: true },
          });
          pathId = createdPath.pathid;

          await tx.learning_path_items.createMany({
            data: validRecEps.map((ep, idx) => ({
              pathid: createdPath.pathid,
              episodeid: ep.episodeid,
              order: idx,
            })),
          });
        } else {
          quotaNotes.push(
            "你已有 1 条免费学习路径，已保留你的原路径（可在下方直接收听体检推荐剧集）",
          );
        }
      }

      // 4. Mark claim code as claimed.
      await tx.toy_report_code.update({
        where: { code },
        data: {
          claimedByUserId: userId,
          claimedAt: new Date(),
        },
      });

      return {
        ok: true as const,
        alreadyClaimed: false,
        pathId,
        pathName,
        importedSentencesCount,
        updatedLearnLevel,
        ...(quotaNotes.length > 0 ? { quotaNote: quotaNotes.join("；") } : {}),
      };
    });
  },
};
