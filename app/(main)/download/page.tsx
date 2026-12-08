import { Metadata } from "next";
import {
  BookOpen,
  Download,
  Headphones,
  Mic,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  isUnsignedAliyunOssUrl,
  loadAndroidReleaseRawConfig,
} from "@/lib/android-release";
import AppPreviewGallery from "@/components/ui/AppPreviewGallery";
import DownloadClient, { type DownloadReleaseProps } from "./DownloadClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "下载远路播客 Android App | 远路",
  description:
    "下载远路播客 Android 版。登录普通账号即可免费在线收听完整的公开剧集，跟着双语字幕逐句精听、循环播放难句、练习听写。",
};

const PREVIEW_SLIDES = [
  {
    src: "/static/images/app-preview/discover.jpg",
    title: "精选播客广场",
    subtitle: "BBC、NPR 等原声分级节目，按兴趣轻松发现",
  },
  {
    src: "/static/images/app-preview/player.jpg",
    title: "沉浸全屏播放器",
    subtitle: "下滑收起、倍速循环、定时关闭与字幕直达",
  },
  {
    src: "/static/images/app-preview/intensive.jpg",
    title: "双语精读与听写",
    subtitle: "词级扫光高亮、点词即查、单句循环精听",
  },
  {
    src: "/static/images/app-preview/speech.jpg",
    title: "AI 音素级语音评测",
    subtitle: "准确度/流利度打分，逐词纠错与音素诊断",
  },
];

const APP_FEATURES = [
  {
    icon: Headphones,
    title: "整集离线与后台连播",
    description:
      "支持离线缓存、全屏下滑播放器、倍速切换、单集循环、播放列表与定时关闭，通勤断网也能畅听。",
  },
  {
    icon: BookOpen,
    title: "精读与听写双模式",
    description:
      "双语字幕逐句同步、词级扫光高亮，点词即查释义音标与词源，单句循环精听与逐词拼写听写。",
  },
  {
    icon: Mic,
    title: "AI 语音跟读评测",
    description:
      "原声对比跟读录音，AI 逐词打分并追踪发音弱项，搭配弱项闯关练习持续打磨口语。",
  },
  {
    icon: Sparkles,
    title: "AI 精讲与双语稿导出",
    description:
      "难点词汇预扫、长难句拆解、跟读句推荐与理解测验，支持导出双语学习稿 PDF。",
  },
  {
    icon: Download,
    title: "生词本与句子本复习",
    description:
      "生词闪卡间隔复习、句子影子跟读，与远路网页版和微信小程序使用同一账号自动同步。",
  },
  {
    icon: RefreshCw,
    title: "应用内一键检查更新",
    description:
      "内置官方版本检查与 SHA-256 完整性校验，后续发版支持应用内一键下载无缝升级。",
  },
];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatPublishedDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function buildReleaseProps(): DownloadReleaseProps | null {
  const raw = loadAndroidReleaseRawConfig();
  if (!raw) return null;

  const downloadUrl =
    raw.apkUrl && !isUnsignedAliyunOssUrl(raw.apkUrl)
      ? raw.apkUrl
      : `/api/mobile/v1/app/download?versionCode=${raw.latestVersionCode}&source=web`;

  const releaseNotes = raw.releaseNotes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    versionCode: raw.latestVersionCode,
    versionName: raw.latestVersionName,
    fileSizeLabel: formatFileSize(raw.fileSizeBytes),
    publishedDate: formatPublishedDate(raw.publishedAt),
    releaseNotes,
    sha256: raw.sha256,
    downloadUrl,
  };
}

export default function DownloadAppPage() {
  const release = buildReleaseProps();

  return (
    <div className="bg-ink-50 dark:bg-ink-950 min-h-screen text-ink-900 dark:text-ink-100 pb-24">
      <div className="container mx-auto px-4 py-10 sm:py-12 max-w-5xl space-y-10">
        {/* 主下载卡 */}
        <section className="bg-white dark:bg-ink-800 border border-ink-100 dark:border-ink-700 rounded-3xl overflow-hidden shadow-xs">
          <div className="px-6 sm:px-8 py-9 text-center border-b border-ink-100 dark:border-ink-700/60">
            <div className="flex justify-center mb-4">
              <img
                src="/static/images/apple-touch-icon-light.png"
                alt="远路播客 App 图标"
                width={68}
                height={68}
                className="w-[68px] h-[68px] rounded-2xl shadow-sm border border-ink-100 dark:hidden"
              />
              <img
                src="/static/images/apple-touch-icon-dark.png"
                alt="远路播客 App 图标"
                width={68}
                height={68}
                className="w-[68px] h-[68px] rounded-2xl shadow-sm border border-ink-700 hidden dark:block"
              />
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-primary-600/10 dark:bg-primary-400/10 text-primary-600 dark:text-primary-400">
              官方客户端 · Android 正式版
            </span>

            <h1 className="text-2xl sm:text-3xl font-bold text-ink-900 dark:text-ink-100 mt-4 mb-2.5">
              下载远路播客 App
            </h1>
            <p className="text-sm sm:text-base text-ink-600 dark:text-ink-300 leading-relaxed max-w-2xl mx-auto">
              <strong className="block font-semibold text-ink-900 dark:text-ink-100 mb-1">
                在线收听、逐句精听和听写这三项核心功能完全免费。
              </strong>
              登录普通账号，就能完整收听公开剧集，跟着双语字幕反复听难句，再逐词写下听到的内容。
            </p>
          </div>

          <DownloadClient release={release} />
        </section>

        {/* 真机手机边框截图画廊 */}
        <AppPreviewGallery slides={PREVIEW_SLIDES} />

        {/* 核心亮点 */}
        <section className="space-y-5">
          <h2 className="text-xl font-bold text-ink-900 dark:text-ink-100 text-center">
            Android App 功能一览
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {APP_FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="bg-white dark:bg-ink-800 border border-ink-100 dark:border-ink-700 rounded-2xl p-6"
              >
                <div className="w-10 h-10 rounded-xl bg-primary-600/10 dark:bg-primary-400/10 flex items-center justify-center mb-4">
                  <feature.icon className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                </div>
                <h3 className="text-sm font-bold text-ink-900 dark:text-ink-100 mb-1.5">
                  {feature.title}
                </h3>
                <p className="text-xs text-ink-500 dark:text-ink-400 leading-relaxed">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
