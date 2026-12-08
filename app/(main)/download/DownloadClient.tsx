"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import TrustAndInstallGuide from "./TrustAndInstallGuide";

export interface DownloadReleaseProps {
  versionCode: number;
  versionName: string;
  fileSizeLabel: string;
  publishedDate: string;
  releaseNotes: string[];
  sha256: string;
  downloadUrl: string;
}

const CANONICAL_DOWNLOAD_PAGE_URL = "https://www.wxkzd.com/download";

export default function DownloadClient({
  release,
}: {
  release: DownloadReleaseProps | null;
}) {
  const [embeddedBrowser, setEmbeddedBrowser] = useState<"微信" | "QQ" | null>(
    null,
  );
  const [showBrowserGuide, setShowBrowserGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"url" | "sha256" | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    if (/MicroMessenger/i.test(ua)) setEmbeddedBrowser("微信");
    else if (/\bQQ\//i.test(ua)) setEmbeddedBrowser("QQ");
  }, []);

  const copyText = async (text: string, key: "url" | "sha256") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      toast.error(
        key === "sha256"
          ? "当前浏览器无法自动复制，请选中校验值手动复制。"
          : `当前浏览器无法自动复制，下载页地址为 ${CANONICAL_DOWNLOAD_PAGE_URL}`,
      );
    }
  };

  const trackExternalDownload = () => {
    if (!release) return;
    // Same-origin download endpoint records downloads server-side; avoid double-counting.
    if (release.downloadUrl.startsWith("/api/mobile/v1/app/download")) return;
    try {
      void fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "ANDROID_APP_DOWNLOAD",
          source: "web",
          metadata: {
            versionCode: release.versionCode,
            versionName: release.versionName,
          },
        }),
        keepalive: true,
      });
    } catch {
      // Silent fail for analytics
    }
  };

  if (!release) {
    return (
      <>
        <p className="p-8 text-center text-sm text-ink-500 dark:text-ink-400">
          安装包正在准备中，你可以先使用下方的网页版或微信小程序。
        </p>
        <TrustAndInstallGuide />
      </>
    );
  }

  return (
    <>
      <div className="p-6 sm:p-8 space-y-6">
        {/* 主下载区：左侧按钮与版本信息 + 右侧桌面端扫码卡片 */}
        <div className="flex flex-col md:flex-row items-center gap-8">
          <div className="flex-1 w-full space-y-5">
            {/* 版本元信息胶囊 */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-primary-600/10 dark:bg-primary-400/10 text-primary-700 dark:text-primary-300">
                <Smartphone className="w-3.5 h-3.5" />
                Android v{release.versionName}
              </span>
              {release.fileSizeLabel && (
                <span className="px-3 py-1 rounded-full bg-ink-100 dark:bg-ink-700 text-ink-600 dark:text-ink-300 font-medium">
                  大小 {release.fileSizeLabel}
                </span>
              )}
              <span className="px-3 py-1 rounded-full bg-ink-100 dark:bg-ink-700 text-ink-600 dark:text-ink-300 font-medium">
                支持 Android 7.0+
              </span>
              {release.publishedDate && (
                <span className="px-3 py-1 rounded-full bg-ink-100 dark:bg-ink-700 text-ink-500 dark:text-ink-400">
                  更新于 {release.publishedDate}
                </span>
              )}
            </div>

            {embeddedBrowser && (
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
                <ExternalLink className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  当前在{embeddedBrowser}
                  内。请点右上角「…」，选择「在默认浏览器中打开」或「用浏览器打开」，再下载安装包。
                </p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-[auto_auto] sm:justify-start items-center gap-3">
              {embeddedBrowser ? (
                <button
                  type="button"
                  onClick={() => setShowBrowserGuide(true)}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-primary-600 hover:bg-primary-700 active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-5 h-5" />
                  在浏览器中下载 Android 版
                </button>
              ) : (
                <a
                  href={release.downloadUrl}
                  download={`yuanlu-v${release.versionName}-release.apk`}
                  onClick={trackExternalDownload}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-primary-600 hover:bg-primary-700 active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all"
                >
                  <Download className="w-5 h-5" />
                  立即下载 Android 版 (v{release.versionName})
                </a>
              )}

              <div className="sm:col-span-2 sm:row-start-2 flex items-start gap-2.5 rounded-xl border border-ink-100 dark:border-ink-700 bg-ink-50 dark:bg-ink-900/70 px-4 py-3 text-xs leading-relaxed text-ink-700 dark:text-ink-300">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-primary-600 dark:text-primary-400" />
                <p>
                  安装时可能看到「禁止安装未知应用」或「未上架应用商店」。这类提示说明手机限制了商店以外的安装来源。
                  <a
                    href="#install-guide"
                    className="inline-block font-medium text-primary-700 dark:text-primary-300 underline underline-offset-2"
                  >
                    查看未上架原因与安装指引
                  </a>
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(CANONICAL_DOWNLOAD_PAGE_URL, "url")}
                className="sm:col-start-2 sm:row-start-1 inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl border border-ink-200 dark:border-ink-600 hover:bg-ink-50 dark:hover:bg-ink-700/60 text-ink-700 dark:text-ink-200 text-sm font-medium transition-colors cursor-pointer"
              >
                {copiedKey === "url" ? (
                  <>
                    <Check className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                    已复制下载页链接
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    复制下载页链接
                  </>
                )}
              </button>
            </div>

            {release.releaseNotes.length > 0 && (
              <div className="rounded-2xl bg-ink-50 dark:bg-ink-900/70 border border-ink-100 dark:border-ink-700/70 p-4 space-y-2">
                <p className="text-xs font-bold text-ink-500 dark:text-ink-400 uppercase tracking-wider">
                  版本更新内容
                </p>
                <ul className="space-y-1.5 text-sm text-ink-700 dark:text-ink-300 leading-relaxed">
                  {release.releaseNotes.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 桌面端 / 扫码下载二维码 */}
          <div className="shrink-0 flex flex-col items-center gap-2.5 p-4 rounded-2xl bg-ink-50 dark:bg-ink-900/70 border border-ink-100 dark:border-ink-700/70">
            <img
              src="/static/images/download-qr.svg"
              alt="扫码打开远路播客 Android 下载页"
              width={160}
              height={160}
              className="w-40 h-40 rounded-xl bg-white p-2 border border-ink-100"
            />
            <div className="text-center">
              <p className="text-xs font-bold text-ink-700 dark:text-ink-200">
                手机扫码下载
              </p>
              <p className="text-[11px] text-ink-400 dark:text-ink-500 mt-0.5">
                推荐使用系统浏览器扫码
              </p>
            </div>
          </div>
        </div>
      </div>
      <TrustAndInstallGuide
        checksum={
          release.sha256
            ? {
                version: release.versionName,
                value: release.sha256,
                copied: copiedKey === "sha256",
                onCopy: () => copyText(release.sha256, "sha256"),
              }
            : undefined
        }
      />

      {showBrowserGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-end p-6 text-white"
          onClick={() => setShowBrowserGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="在浏览器中打开下载指引"
        >
          {/* 右上角箭头指示 */}
          <div className="flex flex-col items-end pr-2 mb-4 animate-bounce">
            <svg
              width="52"
              height="52"
              viewBox="0 0 64 64"
              fill="none"
              className="text-white"
              aria-hidden
            >
              <path
                d="M12 50C24 44 38 30 46 12M46 12L34 16M46 12L50 24"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <div
            className="w-full max-w-sm mx-auto rounded-3xl bg-ink-900 border border-white/15 p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  请在系统浏览器中打开
                </h3>
                <p className="text-xs text-white/70 mt-1">
                  {embeddedBrowser}内可能无法直接下载 Android 安装包
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBrowserGuide(false)}
                aria-label="关闭引导"
                className="p-1.5 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-white/90">
              <li className="flex items-center gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-500 text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <span className="flex items-center gap-1.5 flex-wrap">
                  点击屏幕右上角
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/15">
                    <MoreHorizontal className="w-4 h-4" />
                  </span>
                  按钮
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-500 text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <span>选择「在默认浏览器中打开」</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-500 text-white text-xs font-bold flex items-center justify-center">
                  3
                </span>
                <span>回到本页，点击「立即下载 Android 版」</span>
              </li>
            </ol>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => copyText(CANONICAL_DOWNLOAD_PAGE_URL, "url")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-medium transition-colors"
              >
                {copiedKey === "url" ? (
                  <>
                    <Check className="w-4 h-4 text-primary-300" />
                    已复制链接
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    复制下载页链接
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowBrowserGuide(false)}
                className="px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-bold transition-colors"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
