// lib/podcast-service.ts
import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { generateSignatureUrl } from "@/lib/oss"; // 引入签名方法
import { authWithMobile, isPremiumUser } from "@/core/auth/guard";
import { cache } from "react";

// 由于 getPodcastDetail 是直接调用数据库（Prisma），为了避免在一个请求中重复查询数据库（一次在 Metadata，一次在 Page），
// 建议使用 React 的 cache 进行包裹。
export const getPodcastDetail = cache(async (id: string) => {
  if (!id) return null;

  // 1. 获取当前用户 Session（[B1] Cookie 优先、回退移动 Bearer，保证跨端权益与收藏态一致）
  const session = await authWithMobile();
  const userId = session?.user?.userid;

  // 2. 查询数据库
  const podcastRaw = await prisma.podcast.findFirst({
    where: {
      podcastid: id,
    },
    select: {
      podcastid: true,
      title: true,
      coverUrl: true,
      coverFileName: true,
      description: true,
      platform: true,
      totalPlays: true,
      followerCount: true,
      isEditorPick: true,
      createAt: true,
      tags: {
        select: {
          id: true,
          name: true,
        },
      },
      // 检查播客收藏状态
      podcast_favorites: userId
        ? {
            where: { userid: userId },
            select: { favoriteid: true },
          }
        : false,
      episode: {
        orderBy: {
          publishAt: Prisma.SortOrder.desc,
        },
        select: {
          episodeid: true,
          title: true,
          description: true,
          coverUrl: true,
          coverFileName: true,
          duration: true,
          playCount: true,
          audioUrl: true,
          audioFileName: true,
          subtitleEnUrl: true,
          subtitleEnFileName: true,
          subtitleZhUrl: true,
          subtitleZhFileName: true,
          subtitleBilingualUrl: true,
          subtitleBilingualFileName: true,
          publishAt: true,
          createAt: true,
          status: true,
          isExclusive: true,
          difficulty: true,
          tags: {
            select: { id: true, name: true },
          },
          // 检查单集收藏状态
          episode_favorites: userId
            ? {
                where: { userid: userId },
                select: { favoriteid: true },
              }
            : false,
          // 获取收听历史
          listening_history: userId
            ? {
                where: { userid: userId },
                select: {
                  progressSeconds: true,
                  isFinished: true,
                },
              }
            : false,
        },
      },
    },
  });

  if (!podcastRaw) {
    return null;
  }

  // [P1-4] 列表内含专享剧集时做一次会员判定（非专享列表零开销）：
  // 无权限用户的专享项不签发媒体/字幕直链，也不外泄 OSS 文件名
  // （口径与 episode.service.getPodcastEpisodes 一致，播放走 audio-proxy）
  const canPlayExclusive = podcastRaw.episode.some((ep) => ep.isExclusive)
    ? await isPremiumUser(session?.user)
    : false;

  // 3. 处理 OSS 签名 (逻辑参考 lib/data.ts)
  // 为播客封面生成签名
  if (podcastRaw.coverFileName) {
    try {
      podcastRaw.coverUrl = await generateSignatureUrl(
        podcastRaw.coverFileName,
        3600 * 3,
      );
    } catch (error) {
      console.error("Failed to sign podcast cover url", error);
    }
  }

  // 并行处理所有 episodes 的签名和数据扁平化
  const processedEpisodes = await Promise.all(
    podcastRaw.episode.map(async (ep) => {
      // --- 签名逻辑 ---

      // 封面
      if (ep.coverFileName) {
        try {
          ep.coverUrl = await generateSignatureUrl(ep.coverFileName, 3600 * 3);
        } catch (e) {
          console.error(e);
        }
      }

      // 音频
      if (ep.audioFileName) {
        try {
          ep.audioUrl = await generateSignatureUrl(ep.audioFileName, 3600 * 3);
        } catch (e) {
          console.error(e);
        }
      }

      // 英文字幕
      if (ep.subtitleEnFileName) {
        try {
          ep.subtitleEnUrl = await generateSignatureUrl(
            ep.subtitleEnFileName,
            3600 * 3,
          );
        } catch (e) {
          console.error(e);
        }
      }

      // 中文字幕
      if (ep.subtitleZhFileName) {
        try {
          ep.subtitleZhUrl = await generateSignatureUrl(
            ep.subtitleZhFileName,
            3600 * 3,
          );
        } catch (e) {
          console.error(e);
        }
      }

      // 双语字幕
      if (ep.subtitleBilingualFileName) {
        try {
          ep.subtitleBilingualUrl = await generateSignatureUrl(
            ep.subtitleBilingualFileName,
            3600 * 3,
          );
        } catch (e) {
          console.error(e);
        }
      }

      // --- 数据扁平化逻辑 ---
      const history = ep.listening_history && ep.listening_history[0];

      // [P1-4] 无权限访问的专享剧集：签好的直链也不出站（isExclusive 保留供前端锁态渲染）
      const lockedExclusive = !!ep.isExclusive && !canPlayExclusive;
      if (lockedExclusive) {
        ep.audioUrl = "";
        ep.subtitleEnUrl = "";
        ep.subtitleZhUrl = "";
        ep.subtitleBilingualUrl = "";
      }

      return {
        ...ep,
        // [P1-4] 文件名一并清空，防止二次签名绕过专享墙
        audioFileName: lockedExclusive ? "" : ep.audioFileName,
        subtitleEnFileName: lockedExclusive ? "" : ep.subtitleEnFileName,
        subtitleZhFileName: lockedExclusive ? "" : ep.subtitleZhFileName,
        subtitleBilingualFileName: lockedExclusive
          ? ""
          : ep.subtitleBilingualFileName,
        // 转换收藏状态
        isFavorited: ep.episode_favorites
          ? ep.episode_favorites.length > 0
          : false,
        episode_favorites: undefined,

        // 转换历史进度
        progressSeconds: history ? history.progressSeconds : 0,
        isFinished: history ? history.isFinished : false,
        listening_history: undefined,
      };
    }),
  );

  // 4. 查询同频道的其他播客（排除当前播客）
  let channelPodcasts: Array<{
    podcastid: string;
    title: string;
    coverUrl: string;
    platform: string | null;
    totalPlays: number;
    episodeCount: number;
    tags: Array<{ id: number; name: string }>;
  }> = [];

  if (podcastRaw.platform) {
    const rawChannelPodcasts = await prisma.podcast.findMany({
      where: {
        platform: {
          equals: podcastRaw.platform,
          mode: "insensitive",
        },
        podcastid: {
          not: podcastRaw.podcastid,
        },
      },
      orderBy: {
        totalPlays: Prisma.SortOrder.desc,
      },
      take: 6, // fetch 6 to determine if "more" navigation is needed
      select: {
        podcastid: true,
        title: true,
        coverUrl: true,
        coverFileName: true,
        platform: true,
        totalPlays: true,
        tags: {
          take: 2,
          select: { id: true, name: true },
        },
        _count: {
          select: { episode: true },
        },
      },
    });

    channelPodcasts = await Promise.all(
      rawChannelPodcasts.map(async (p) => {
        let coverUrl = p.coverUrl;
        if (p.coverFileName) {
          try {
            coverUrl = await generateSignatureUrl(p.coverFileName, 3600 * 3);
          } catch (e) {
            console.error(
              `Failed to sign cover for channel podcast ${p.podcastid}`,
              e,
            );
          }
        }
        return {
          podcastid: p.podcastid,
          title: p.title,
          coverUrl,
          platform: p.platform,
          totalPlays: p.totalPlays,
          episodeCount: p._count.episode,
          tags: p.tags,
        };
      }),
    );
  }

  // 5. 返回最终结果
  return {
    ...podcastRaw,
    isFavorited: podcastRaw.podcast_favorites
      ? podcastRaw.podcast_favorites.length > 0
      : false,
    podcastFavorites: undefined,
    episode: processedEpisodes,
    channelPodcasts,
  };
});

/**
 * [新增] 获取用于生成 Sitemap 的播客列表数据
 * 直接查询数据库，避免构建时 fetch 失败
 */
export async function getPodcastsForSitemap() {
  const podcasts = await prisma.podcast.findMany({
    where: {
      // 确保只收录公开或有效的播客
      coverFileName: { not: null },
    },
    select: {
      podcastid: true,
      createAt: true,
    },
    orderBy: {
      createAt: Prisma.SortOrder.desc,
    },
  });
  return podcasts;
}

/**
 * Fetch published episodes for sitemap generation directly from the database.
 */
export async function getEpisodesForSitemap(limit = 20000) {
  return prisma.episode.findMany({
    where: {
      status: "published",
    },
    select: {
      episodeid: true,
      updateAt: true,
      publishAt: true,
      createAt: true,
    },
    orderBy: {
      publishAt: Prisma.SortOrder.desc,
    },
    take: limit,
  });
}
