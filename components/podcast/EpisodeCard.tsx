import React, { useRef, useEffect } from "react";
import DifficultyBadge from "@/components/ui/DifficultyBadge";
import ProBadge from "@/components/ui/ProBadge";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  EllipsisHorizontalIcon,
  ClockIcon,
  CalendarIcon,
  ArrowDownTrayIcon,
  QueueListIcon,
  ShareIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import {
  PlayIcon as PlaySolidIcon,
  CheckCircleIcon as CheckCircleSolidIcon,
  PauseIcon,
  LockClosedIcon as LockClosedSolidIcon,
} from "@heroicons/react/24/solid";
import { Headphones } from "lucide-react";
import { formatTime, formatChineseDate } from "@/lib/tools";
import { Episode } from "@/core/episode/episode.entity";
import { usePlayerStore } from "@/store/player-store";
import { useUIStore } from "@/store/ui-store";
import { toast } from "sonner";
import { useSession } from "next-auth/react";
import { checkExclusivePlay } from "@/lib/client/auth-utils";

interface EpisodeWithProgress extends Episode {
  progressSeconds?: number;
  isFinished?: boolean;
}

interface EpisodeCardProps {
  episode: EpisodeWithProgress;
  podcastCoverUrl: string;
  isCurrentPlaying: boolean;
  isCurrentPaused: boolean;
  activeMenuId: string | null;
  onMenuToggle: (id: string | null) => void;
  onPlayClick: (e: React.MouseEvent, episode: Episode) => void;
  onRowClick: (episode: Episode) => void;
}

export default function EpisodeCard({
  episode,
  podcastCoverUrl,
  isCurrentPlaying,
  isCurrentPaused,
  activeMenuId,
  onMenuToggle,
  onPlayClick,
  onRowClick,
}: EpisodeCardProps) {
  const { data: session } = useSession();
  const {
    currentEpisode,
    addToPlaylist,
    setCurrentEpisode,
    setCurrentAudioUrl,
    setIsPlaying,
  } = usePlayerStore();
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    onMenuToggle(null);
    if (!checkExclusivePlay(episode, session)) return;
    addToPlaylist(episode as Episode);

    // 如果当前没有剧集在播放器中，则设置当前剧集以显示 PlayControlBar
    if (!currentEpisode) {
      setCurrentEpisode(episode as Episode);
      setCurrentAudioUrl(episode.audioUrl || "");
      setIsPlaying(false);
    }

    toast.success("已加入播放列表");
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    onMenuToggle(null);
    if (!episode.episodeid) {
      toast.error("单集信息不完整");
      return;
    }

    if (!session?.user) {
      toast.error("音频下载仅对会员开放");
      return;
    }

    if (session.user.role !== "PREMIUM" && session.user.role !== "ADMIN") {
      useUIStore.getState().openPremiumModal("episode_audio_download");
      return;
    }

    try {
      const res = await fetch(
        `/api/episode/download?episodeid=${episode.episodeid}`,
      );
      const data = await res.json();

      if (!data.success || !data.downloadUrl) {
        throw new Error(data.error || "获取下载链接失败");
      }

      const a = document.createElement("a");
      a.href = data.downloadUrl;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success("正在开始下载音频");
    } catch (error) {
      console.error("Failed to download audio:", error);
      toast.error("下载失败，请重试");
    }
  };

  const handleMarkAsPlayed = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/episode/${episode.episodeid}/progress`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          progressSeconds: episode.duration,
          isFinished: true,
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast.success("已标记为已播");
        onMenuToggle(null); // 关闭菜单
        router.refresh();
      } else {
        toast.error(data.message || "操作失败");
      }
    } catch (error) {
      console.error("Failed to mark as played:", error);
      toast.error("网络错误");
    }
  };

  const handleShare = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const shareUrl = `${window.location.origin}/episode/${episode.episodeid}`;
      await navigator.clipboard.writeText(shareUrl);
      toast.success("播客剧集链接地址已复制");
      if (isMenuOpen) {
        onMenuToggle(null);
      }
    } catch {
      toast.error("复制链接失败");
    }
  };

  const progressSeconds = episode.progressSeconds || 0;
  const isFinished = episode.isFinished || false;
  const duration = episode.duration || 0;

  const displayCover =
    episode.coverUrl || podcastCoverUrl || "/placeholder.png";

  let progressPercentage = 0;
  if (isFinished) {
    progressPercentage = 100;
  } else if (duration > 0) {
    progressPercentage = Math.min((progressSeconds / duration) * 100, 100);
  }

  const isMenuOpen = activeMenuId === episode.episodeid;

  // Close dropdown on outside click
  useEffect(() => {
    if (!isMenuOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onMenuToggle(null);
      }
    };

    document.addEventListener("pointerdown", handleClickOutside);
    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
    };
  }, [isMenuOpen, onMenuToggle]);

  const isLocked =
    episode.isExclusive &&
    (!session?.user ||
      (session.user.role !== "PREMIUM" && session.user.role !== "ADMIN"));

  return (
    <div
      className={`group flex flex-col sm:flex-row gap-4 p-3 sm:p-4 rounded-xl shadow-e1 border transition-all duration-300 cursor-pointer relative ${
        isMenuOpen ? "z-40" : "z-0"
      } ${
        isCurrentPlaying || isCurrentPaused
          ? "bg-primary-600/5 dark:bg-primary-400/5 border-primary-600/30 dark:border-primary-400/30"
          : "bg-base-100 border-base-200 hover:bg-base-200"
      }`}
      onClick={() => onRowClick(episode as Episode)}
    >
      {/* 封面 & 播放按钮 - 强制使用 aspect-video (16:9) 保持比例一致 */}
      <div className="relative w-full sm:w-40 lg:w-64 aspect-video shrink-0 rounded-lg overflow-hidden bg-base-200 border border-base-200">
        <Image
          src={displayCover}
          alt={episode.title}
          fill
          className="object-cover transition-transform duration-500 group-hover:scale-105"
        />

        {/* PRO and Play count badges (top left) */}
        <div className="absolute top-2 left-2 z-10 flex gap-1.5 items-center">
          {episode.isExclusive && <ProBadge size="sm" />}
          {episode.playCount !== undefined && (
            <div className="bg-[rgba(20,20,30,0.8)] text-white backdrop-blur-md px-1.5 py-0.5 rounded shadow-sm text-[11px] font-medium flex items-center tracking-wide">
              <Headphones className="w-3 h-3 mr-1 opacity-80" />
              {episode.playCount.toLocaleString()}
            </div>
          )}
        </div>

        {/* Difficulty badge (top right) */}
        {episode.difficulty && (
          <div className="absolute top-2 right-2 z-10">
            <DifficultyBadge level={episode.difficulty} />
          </div>
        )}

        {/* Category badge (bottom left) */}
        {episode.tags && episode.tags.length > 0 && (
          <div className="absolute bottom-2 left-2 z-10">
            <div className="flex bg-error-100/95 text-error-700 px-2 py-0.5 rounded shadow-sm font-bold text-xs items-center">
              <PlaySolidIcon className="w-3 h-3 mr-1" />
              {episode.tags[0].name}
            </div>
          </div>
        )}

        {/* Duration badge (bottom right) */}
        <div className="absolute bottom-2 right-2 z-10">
          <div className="flex bg-black/70 text-white backdrop-blur-sm px-2 py-0.5 rounded shadow-sm text-xs font-medium items-center">
            <ClockIcon className="w-3 h-3 mr-1" />
            {formatTime(episode.duration)}
          </div>
        </div>

        <div className="hidden sm:flex absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center z-20">
          <button
            onClick={(e) => onPlayClick(e, episode as Episode)}
            className="w-12 h-12 bg-white/90 text-primary-600 dark:text-primary-400 rounded-full flex items-center justify-center shadow-xl hover:scale-110 active:scale-95 transition-transform"
          >
            {isCurrentPlaying ? (
              <PauseIcon className="w-6 h-6" />
            ) : isLocked ? (
              <LockClosedSolidIcon className="w-6 h-6" />
            ) : (
              <PlaySolidIcon className="w-6 h-6 ml-1" />
            )}
          </button>
        </div>
        {/* 移动端常显播放按钮 - 居中显示以避免遮挡右下角 badge */}
        <div className="sm:hidden absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
          <button
            onClick={(e) => onPlayClick(e, episode as Episode)}
            className="w-10 h-10 bg-primary-600/90 dark:bg-primary-400/90 text-white rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform backdrop-blur-sm pointer-events-auto"
          >
            {isCurrentPlaying ? (
              <PauseIcon className="w-5 h-5" />
            ) : isLocked ? (
              <LockClosedSolidIcon className="w-5 h-5" />
            ) : (
              <PlaySolidIcon className="w-5 h-5 ml-1" />
            )}
          </button>
        </div>
        {/* 移动端进度条 */}
        {progressPercentage > 0 && (
          <div className="sm:hidden absolute bottom-0 left-0 w-full h-1 bg-base-300/50 z-30">
            <div
              className={`h-full ${isFinished ? "bg-success" : "bg-primary-600 dark:bg-primary-400"}`}
              style={{ width: `${progressPercentage}%` }}
            ></div>
          </div>
        )}
      </div>

      {/* 信息区 */}
      <div className="flex-1 min-w-0 flex flex-col justify-center py-1">
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <h3
            className={`text-base sm:text-lg font-bold break-words line-clamp-2 leading-tight transition-colors ${
              isCurrentPlaying
                ? "text-primary-600 dark:text-primary-400"
                : "text-base-content group-hover:text-primary-600 dark:group-hover:text-primary-400"
            }`}
          >
            <Link
              href={`/episode/${episode.episodeid}`}
              onClick={(e) => e.stopPropagation()}
              className="focus:outline-none"
            >
              {episode.title}
            </Link>
          </h3>
          {/* 操作按钮组 (移动端常显，桌面端悬浮显示) */}
          <div className="flex items-center gap-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            <button
              className="hidden sm:flex p-2 text-base-content/40 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-600/10 dark:hover:bg-primary-400/10 rounded-full transition-colors"
              onClick={handleAdd}
              title="加入播放队列"
            >
              <QueueListIcon className="w-5 h-5" />
            </button>
            <button
              className="hidden sm:flex p-2 text-base-content/40 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-600/10 dark:hover:bg-primary-400/10 rounded-full transition-colors"
              onClick={handleShare}
            >
              <ShareIcon className="w-5 h-5" />
            </button>

            {/* DaisyUI Dropdown for more actions */}
            <div
              ref={menuRef}
              className={`dropdown dropdown-end ${isMenuOpen ? "dropdown-open" : ""}`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="p-2 text-base-content/60 hover:text-base-content rounded-full hover:bg-base-300 transition-colors !pointer-events-auto"
                onClick={(e) => {
                  e.stopPropagation();
                  onMenuToggle(isMenuOpen ? null : episode.episodeid);
                }}
                aria-expanded={isMenuOpen}
                aria-haspopup="true"
                aria-label="更多操作"
              >
                <EllipsisHorizontalIcon className="w-6 h-6 sm:w-5 sm:h-5" />
              </button>
              {isMenuOpen && (
                <ul
                  tabIndex={0}
                  className="dropdown-content menu bg-base-100 rounded-xl z-[100] w-48 p-2 shadow-xl border border-base-200 mt-2"
                >
                  <li>
                    <button
                      onClick={handleDownload}
                      className="flex items-center gap-3"
                    >
                      <ArrowDownTrayIcon className="w-4 h-4" />
                      下载
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={handleAdd}
                      className="flex items-center gap-3"
                    >
                      <QueueListIcon className="w-4 h-4" />
                      加入播放队列
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={handleMarkAsPlayed}
                      className="flex items-center gap-3"
                    >
                      <ArrowPathIcon className="w-4 h-4" />
                      标记为已播
                    </button>
                  </li>
                  <div className="divider my-0"></div>
                  <li>
                    <button
                      onClick={handleShare}
                      className="flex items-center gap-3"
                    >
                      <ShareIcon className="w-4 h-4" />
                      分享
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>

        <p className="text-sm text-base-content/60 line-clamp-2 leading-relaxed mb-3">
          {episode.description || "暂无简介"}
        </p>

        <div className="flex items-center justify-between mt-auto">
          <div className="flex items-center gap-3 text-xs font-medium text-base-content/50">
            <span className="flex items-center gap-1.5 bg-base-200/50 px-2.5 py-1 rounded-lg border border-base-200/50">
              <CalendarIcon className="w-3.5 h-3.5" />
              {formatChineseDate(episode.publishAt)}
            </span>
            {/* <span className="flex items-center gap-1.5 bg-base-200/50 px-2.5 py-1 rounded-lg border border-base-200/50">
              <ClockIcon className="w-3.5 h-3.5" />
              {formatTime(episode.duration)}
            </span> */}
          </div>

          {/* 桌面端进度条 */}
          {progressPercentage > 0 && (
            <div className="hidden sm:flex items-center gap-2 w-32">
              <div className="flex-1 h-1.5 bg-base-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    isFinished
                      ? "bg-success"
                      : "bg-primary-600 dark:bg-primary-400"
                  }`}
                  style={{
                    width: `${progressPercentage}%`,
                  }}
                ></div>
              </div>
              {isFinished && (
                <CheckCircleSolidIcon className="w-4 h-4 text-success shrink-0" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
