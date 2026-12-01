"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";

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
  const [isWeChat, setIsWeChat] = useState(false);
  const [showWeChatGuide, setShowWeChatGuide] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"url" | "sha256" | null>(null);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsWeChat(/MicroMessenger/i.test(navigator.userAgent));
    }
  }, []);

  const copyText = async (text: string, key: "url" | "sha256") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Fallback: ignore if clipboard API unavailable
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
      <div className="p-8 text-center text-sm text-ink-500 dark:text-ink-400">
        安装包正在准备中，请稍后再试或通过网页版收听。
      </div>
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

            {/* 更新说明 */}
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

            {/* 下载按钮 */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {isWeChat ? (
                <button
                  type="button"
                  onClick={() => setShowWeChatGuide(true)}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-primary-600 hover:bg-primary-700 active:scale-[0.99] text-white font-bold text-base shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-5 h-5" />
                  立即下载 Android 版 (v{release.versionName})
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

              <button
                type="button"
                onClick={() => copyText(CANONICAL_DOWNLOAD_PAGE_URL, "url")}
                className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl border border-ink-200 dark:border-ink-600 hover:bg-ink-50 dark:hover:bg-ink-700/60 text-ink-700 dark:text-ink-200 text-sm font-medium transition-colors cursor-pointer"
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

            {/* 微信内置浏览器行内提示 */}
            {isWeChat && (
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <ExternalLink className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  检测到当前在微信内打开，微信会拦截直接下载
                  APK。点击上方下载按钮或直接点右上角 <strong>···</strong>{" "}
                  选择「在默认浏览器中打开」即可下载安装。
                </span>
              </div>
            )}

            <p className="text-xs text-ink-400 dark:text-ink-500 flex items-center justify-center md:justify-start gap-1.5">
              <ShieldCheck className="w-4 h-4 text-primary-600 dark:text-primary-400 shrink-0" />
              官方数字签名 Release 安装包 · 支持应用内 SHA-256 校验一键升级
            </p>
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

        {/* 折叠区：安装指引与 SHA-256 校验信息 */}
        <div className="border-t border-ink-100 dark:border-ink-700/60 pt-4">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-ink-500 dark:text-ink-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors cursor-pointer"
          >
            {showDetails ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            安装指引与 SHA-256 完整性校验信息
          </button>

          {showDetails && (
            <div className="mt-4 rounded-2xl bg-ink-50 dark:bg-ink-900/60 border border-ink-100 dark:border-ink-700/60 p-4 space-y-4 text-xs text-ink-600 dark:text-ink-300">
              <div className="space-y-1.5">
                <p className="font-bold text-ink-800 dark:text-ink-100">
                  安装步骤说明
                </p>
                <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                  <li>
                    点击「立即下载 Android 版」下载官方签名包{" "}
                    <code className="px-1.5 py-0.5 rounded bg-ink-200/60 dark:bg-ink-800">
                      yuanlu-v{release.versionName}-release.apk
                    </code>
                    。
                  </li>
                  <li>
                    首次通过浏览器安装时，若系统提示「禁止安装未知应用」，请按系统引导开启对应浏览器的安装权限后继续安装。
                  </li>
                  <li>
                    安装后登录原有远路账号，网页版、小程序与 App
                    的收听进度、生词本、句子本及会员权益自动实时同步。
                  </li>
                </ol>
              </div>

              {release.sha256 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-ink-800 dark:text-ink-100">
                      安装包 SHA-256 校验值
                    </p>
                    <button
                      type="button"
                      onClick={() => copyText(release.sha256, "sha256")}
                      className="inline-flex items-center gap-1 text-primary-600 dark:text-primary-400 hover:underline cursor-pointer"
                    >
                      {copiedKey === "sha256" ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          复制
                        </>
                      )}
                    </button>
                  </div>
                  <code className="block break-all rounded-xl bg-white dark:bg-ink-950 border border-ink-200/70 dark:border-ink-700 px-3 py-2 font-mono text-[11px] text-ink-700 dark:text-ink-300">
                    {release.sha256}
                  </code>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 微信内置浏览器拦截全屏引导遮罩 */}
      {showWeChatGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-end p-6 text-white"
          onClick={() => setShowWeChatGuide(false)}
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
                  微信内置浏览器暂不支持直接下载 Android 安装包
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowWeChatGuide(false)}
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
                <span>点击「立即下载」即可下载并安装</span>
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
                onClick={() => setShowWeChatGuide(false)}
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
