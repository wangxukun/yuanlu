"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Headphones,
  Loader2,
  LogIn,
  Radio,
  Search,
  Sparkles,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import type {
  ClaimExecutionResult,
  PreviewClaimResult,
} from "@/core/toy/report-claim.service";

interface ClaimClientProps {
  initialCode: string;
  isLoggedIn: boolean;
  userNickname: string | null;
}

const RADAR_LABELS: Array<{
  key: keyof PreviewClaimResult["payload"]["radar"];
  label: string;
}> = [
  { key: "speed", label: "抗语速极限" },
  { key: "liaison", label: "连读吞音破译" },
  { key: "ukAccent", label: "英音耐受度" },
  { key: "usAccent", label: "美音耐受度" },
  { key: "context", label: "真实语境抓意" },
];

function formatDurationMins(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} 分钟`;
}

export default function ClaimClient({
  initialCode,
  isLoggedIn,
  userNickname,
}: ClaimClientProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewClaimResult | null>(null);
  const [claimResult, setClaimResult] = useState<ClaimExecutionResult | null>(
    null,
  );

  const fetchPreview = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) {
      setErrorMsg("请输入 6 位学习档案码（例如 YL-7K3M）");
      return;
    }

    setLoadingPreview(true);
    setErrorMsg(null);
    setClaimResult(null);

    try {
      const res = await fetch(
        `/api/toy/earbench/claim?code=${encodeURIComponent(clean)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setPreview(null);
        setErrorMsg(json.error || "查询档案码失败，请检查输入");
        return;
      }
      setPreview(json.data as PreviewClaimResult);
    } catch {
      setPreview(null);
      setErrorMsg("网络请求失败，请稍后重试");
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      void fetchPreview(initialCode);
    }
  }, [initialCode, fetchPreview]);

  const handleSubmitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchPreview(codeInput);
  };

  const handleClaim = async () => {
    if (!preview) return;
    setClaiming(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/toy/earbench/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: preview.code }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json.error || "认领失败，请稍后重试";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      const data = json.data as ClaimExecutionResult;
      setClaimResult(data);
      setPreview((prev) =>
        prev
          ? { ...prev, alreadyClaimed: true, claimedByCurrentUser: true }
          : prev,
      );
      toast.success(
        data.alreadyClaimed
          ? "该档案已同步至你的远路账号"
          : "学习档案认领成功，已为你生成专属修补清单！",
      );
    } catch {
      setErrorMsg("网络异常，请稍后重试");
      toast.error("网络异常，请稍后重试");
    } finally {
      setClaiming(false);
    }
  };

  const loginCallback = `/claim${
    preview?.code || codeInput.trim()
      ? `?code=${encodeURIComponent(preview?.code || codeInput.trim())}`
      : ""
  }`;

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 text-ink-900 dark:text-ink-100 pb-24">
      <div className="container mx-auto max-w-3xl px-4 py-10 sm:py-14 space-y-6">
        {/* Hero card */}
        <section className="rounded-3xl border border-ink-100 dark:border-ink-700 bg-white dark:bg-ink-800 p-6 sm:p-8 shadow-e1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 dark:bg-primary-900/40 px-3 py-1 text-xs font-semibold text-primary-700 dark:text-primary-300">
            <Radio className="h-3.5 w-3.5" />B 站 EarBench × 远路播客
            跨端档案同步
          </div>

          <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight">
            认领你的英语听力体检档案
          </h1>
          <p className="mt-2 text-sm text-ink-600 dark:text-ink-300 leading-relaxed">
            输入你在 B 站 Toy《英语听力性能测试｜远路原声精听》中获得的 6
            位档案编号，即可一键导入你的 CEFR
            听力画像、收藏原句，并免费生成专属播客精听修补清单。
          </p>

          <form
            onSubmit={handleSubmitLookup}
            className="mt-6 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="输入 6 位档案码，例如 YL-7K3M"
              maxLength={12}
              className="flex-1 rounded-xl border border-ink-200 dark:border-ink-600 bg-ink-50/70 dark:bg-ink-900 px-4 py-3 text-base font-mono tracking-widest uppercase outline-none focus:border-primary-600 focus:ring-2 focus:ring-primary-500/20"
            />
            <button
              type="submit"
              disabled={loadingPreview}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 px-6 py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60"
            >
              {loadingPreview ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              查询档案
            </button>
          </form>

          {errorMsg && (
            <p className="mt-3 text-xs font-medium text-error-500">
              {errorMsg}
            </p>
          )}
        </section>

        {/* Preview card */}
        {preview && (
          <section className="rounded-3xl border border-ink-100 dark:border-ink-700 bg-white dark:bg-ink-800 overflow-hidden shadow-e1">
            <div className="border-b border-ink-100 dark:border-ink-700 bg-primary-50/60 dark:bg-primary-950/30 px-6 py-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-primary-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    {preview.payload.cefr}
                  </span>
                  <span className="font-mono text-xs text-ink-500 dark:text-ink-400">
                    档案编号 {preview.formattedCode}
                  </span>
                </div>
                <h2 className="mt-2 text-xl font-bold">
                  {preview.payload.titleBadge}
                </h2>
                {preview.payload.roastLine && (
                  <p className="mt-1 text-xs text-ink-600 dark:text-ink-300">
                    {preview.payload.roastLine}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4 rounded-2xl border border-ink-200/80 dark:border-ink-700 bg-white dark:bg-ink-900 px-4 py-3 text-center">
                <div>
                  <div className="text-xl font-bold text-primary-600 dark:text-primary-400">
                    {preview.payload.maxWpm}
                  </div>
                  <div className="text-[11px] text-ink-500">最高 WPM</div>
                </div>
                <div className="h-8 w-px bg-ink-200 dark:bg-ink-700" />
                <div>
                  <div className="text-xl font-bold text-accent-500">
                    {preview.payload.compositeScore}
                  </div>
                  <div className="text-[11px] text-ink-500">综合听力分</div>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* 5-dim breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {RADAR_LABELS.map(({ key, label }) => {
                  const score = preview.payload.radar[key];
                  return (
                    <div
                      key={key}
                      className="rounded-xl bg-ink-50 dark:bg-ink-900/70 px-3.5 py-2.5"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-ink-600 dark:text-ink-300 font-medium">
                          {label}
                        </span>
                        <span className="font-bold text-ink-900 dark:text-ink-100">
                          {score}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-ink-200 dark:bg-ink-700 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary-600 dark:bg-primary-400"
                          style={{
                            width: `${Math.min(100, Math.max(0, score))}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Weak liaisons */}
              {preview.payload.weakLiaisons.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-500 mb-2">
                    重点修补连读 / 弱读盲区
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {preview.payload.weakLiaisons.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full bg-accent-50 dark:bg-accent-950/50 border border-accent-200 dark:border-accent-800 px-3 py-1 text-xs font-medium text-accent-700 dark:text-accent-300"
                      >
                        <Sparkles className="h-3 w-3" />
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommended full episodes */}
              {preview.episodes.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-500 mb-2.5">
                    为你匹配的完整原声剧集（免费在线精听与听写）
                  </h3>
                  <div className="space-y-2">
                    {preview.episodes.map((ep) => (
                      <Link
                        key={ep.episodeid}
                        href={`/episode/${ep.episodeid}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 dark:border-ink-700 bg-ink-50/60 dark:bg-ink-900/50 px-4 py-3 hover:border-primary-400 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">
                            {ep.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-500">
                            <span>{ep.podcastTitle}</span>
                            {ep.difficulty && (
                              <span className="rounded bg-ink-200/70 dark:bg-ink-700 px-1.5 py-0.5 text-[10px] font-semibold">
                                {ep.difficulty}
                              </span>
                            )}
                            {ep.duration > 0 && (
                              <span>{formatDurationMins(ep.duration)}</span>
                            )}
                          </div>
                        </div>
                        <Volume2 className="h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Claim CTA / Status */}
              <div className="border-t border-ink-100 dark:border-ink-700 pt-5">
                {claimResult ? (
                  <div className="rounded-2xl border border-primary-200 dark:border-primary-800 bg-primary-50/70 dark:bg-primary-950/30 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-primary-700 dark:text-primary-300">
                      <CheckCircle2 className="h-5 w-5" />
                      档案已导入你的远路账号
                    </div>
                    <p className="text-xs text-ink-600 dark:text-ink-300 leading-relaxed">
                      已同步收藏句 {claimResult.importedSentencesCount} 条
                      {claimResult.updatedLearnLevel
                        ? ` · 初始等级已设为 ${claimResult.updatedLearnLevel}`
                        : ""}
                      {claimResult.pathName
                        ? ` · 已创建学习路径《${claimResult.pathName}》`
                        : ""}
                      。
                    </p>
                    {claimResult.quotaNote && (
                      <p className="text-xs text-accent-700 dark:text-accent-300">
                        提示：{claimResult.quotaNote}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      <Link
                        href="/library/learning-paths"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 px-4 py-2 text-xs font-semibold text-white"
                      >
                        前往我的修补清单
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href="/library/sentences"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 dark:border-ink-600 bg-white dark:bg-ink-900 px-4 py-2 text-xs font-semibold"
                      >
                        查看句子本
                      </Link>
                    </div>
                  </div>
                ) : !isLoggedIn ? (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl bg-ink-50 dark:bg-ink-900 p-4">
                    <div className="text-xs text-ink-600 dark:text-ink-300">
                      登录或免费注册远路账号后，即可一键导入该体检画像、
                      {preview.savedClipsCount} 条收藏原句与专属修补清单。
                    </div>
                    <Link
                      href={`/login?callbackUrl=${encodeURIComponent(loginCallback)}`}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      <LogIn className="h-4 w-4" />
                      登录后一键认领
                    </Link>
                  </div>
                ) : preview.alreadyClaimed && !preview.claimedByCurrentUser ? (
                  <div className="rounded-xl bg-error-50 dark:bg-error-950/30 p-3.5 text-xs text-error-600 dark:text-error-300">
                    该档案码已被其他远路账号认领。如需同步，请在 B 站 Toy
                    重新生成一个新的 6 位档案码。
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="text-xs text-ink-500">
                      当前账号：
                      <span className="font-semibold text-ink-900 dark:text-ink-100">
                        {userNickname || "已登录远路学友"}
                      </span>
                      （含 {preview.savedClipsCount} 条收藏句与{" "}
                      {preview.episodes.length} 集推荐原声）
                    </div>
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={handleClaim}
                      className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {claiming ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Headphones className="h-4 w-4" />
                      )}
                      {preview.claimedByCurrentUser
                        ? "查看已认领记录"
                        : "立即认领到我的远路账号"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
