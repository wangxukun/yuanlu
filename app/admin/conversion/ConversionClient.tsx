"use client";

import React from "react";
import {
  TrendingUp,
  MousePointerClick,
  ShieldAlert,
  Lock,
  Crown,
  ArrowRight,
  Download,
  Smartphone,
  MessageCircle,
  Globe,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { format } from "date-fns";
import type {
  ConversionStats,
  YearTrafficHeatmap,
  AcquisitionRow,
} from "@/lib/actions/conversion-actions";
import type { ClientPeriodAnalytics } from "@/core/stats/client-analytics.service";
import {
  YearHeatmap,
  HEATMAP_PRIMARY_LEVELS,
  HEATMAP_INFO_LEVELS,
  HEATMAP_ACCENT_LEVELS,
} from "@/components/admin/YearHeatmap";
import Link from "next/link";

const EVENT_LABELS: Record<string, string> = {
  TRIAL_REACHED: "练习触墙",
  PREMIUM_MODAL_OPEN: "弹窗打开",
  QUOTA_BLOCKED: "配额拦截",
  ANDROID_APP_DOWNLOAD: "Android 下载",
};

const SOURCE_LABELS: Record<string, string> = {
  speech_practice: "语音练习试用（前5句）",
  trial_unlock: "试用解锁横幅",
  trial_complete: "体验结束解锁 CTA",
  speech_quota: "评测配额用尽",
  speech_evaluation: "评测配额拦截（调用）",
  speech_save: "评测配额拦截（保存）",
  vocabulary_total: "生词本总量已满",
  vocabulary_daily: "生词每日上限",
  dictionary_daily: "词典每日查询上限",
  dictionary_quota: "词典配额弹窗",
  pronunciation_locked: "弱项本锁定提示",
  pronunciation_trial: "弱项本试用（前3条）",
  sentence_total: "句子收藏配额拦截",
  sentence_quota: "句子本容量已满",
  review_eval_quota: "复习评测日池用尽",
  sentence_review_advanced: "高级复习模式锁定",
  sentence_export: "句子本导出锁定",
  diagnostic_report: "发音诊断报告锁定",
  stats_report: "学习报表锁定",
  history_playback: "跟读历史回放锁定",
  path_quota: "学习路径容量已满",
  path_ai_generate: "AI 路径生成锁定",
  episode_deep_dive: "AI 剧集精讲锁定",
  admin_claim: "管理员认领找回",
  self_service: "用户自助找回",
  episode_audio_download: "音频下载",
  episode_practice: "剧集练习",
  exclusive_play: "专享播放（已停用）",
  web: "网页下载页",
  in_app: "应用内更新",
  direct: "直链下载",
  unknown: "未标注来源",
};

const EVENT_COLORS: Record<string, string> = {
  TRIAL_REACHED: "#f59e0b",
  PREMIUM_MODAL_OPEN: "#8b5cf6",
  QUOTA_BLOCKED: "#ef4444",
};

// 获客来源分布的中文标签（gzh_* = 小程序码归因，web_* = 网页注册自报）
const ACQUISITION_LABELS: Record<string, string> = {
  gzh_follow: "公众号 · 关注欢迎",
  gzh_c1: "文章 C1 · 产品总览",
  gzh_a2: "文章 A2 · BBC六分钟",
  gzh_a3: "文章 A3 · VOA",
  gzh_w1_b: "每周精听 W1",
  gzh_w2_b: "每周精听 W2",
  web_bilibili: "网页注册 · B站",
  web_xiaohongshu: "网页注册 · 小红书",
  web_douyin: "网页注册 · 抖音",
  web_gzh: "网页注册 · 公众号",
  web_sph: "网页注册 · 视频号",
  web_weapp: "网页注册 · 小程序",
  web_search: "网页注册 · 搜索引擎",
  web_friend: "网页注册 · 朋友推荐",
  web_other: "网页注册 · 其他",
};

export default function ConversionClient({
  stats,
  yearTraffic,
  acquisition,
  clientAnalytics,
}: {
  stats: ConversionStats;
  yearTraffic: YearTrafficHeatmap;
  acquisition: AcquisitionRow[];
  clientAnalytics: ClientPeriodAnalytics;
}) {
  const summaryOf = (type: string) =>
    stats.summary.find((s) => s.eventType === type);

  const trial = summaryOf("TRIAL_REACHED");
  const modal = summaryOf("PREMIUM_MODAL_OPEN");
  const quota = summaryOf("QUOTA_BLOCKED");

  // 漏斗：触墙（试用 + 配额）→ 弹窗 → 新订阅
  const modalToSub =
    modal && modal.users > 0
      ? ((stats.newSubscriptions / modal.users) * 100).toFixed(1)
      : "—";

  // [P3-d] 复习闭环子漏斗：按 source 维度取数，为 30 条/5 次两个参数的
  // A/B 调参提供数据闭环（报告 4.5/4.6）
  const srcRow = (eventType: string, source: string) =>
    stats.sources.find((s) => s.eventType === eventType && s.source === source);
  const subFunnels = [
    {
      name: "句子收藏触墙",
      wall: srcRow("QUOTA_BLOCKED", "sentence_total"),
      modal: srcRow("PREMIUM_MODAL_OPEN", "sentence_quota"),
      note: "容量 30 条（暂存承接后弹窗）",
    },
    {
      name: "复习评测触墙",
      wall: srcRow("QUOTA_BLOCKED", "speech_evaluation"),
      modal: (() => {
        const review = srcRow("PREMIUM_MODAL_OPEN", "review_eval_quota");
        const learn = srcRow("PREMIUM_MODAL_OPEN", "speech_quota");
        if (!review && !learn) return undefined;
        return {
          eventType: "PREMIUM_MODAL_OPEN",
          source: "review_eval_quota+speech_quota",
          times: (review?.times ?? 0) + (learn?.times ?? 0),
          users: -1, // 两 source 独立用户可能重叠，合并用户数无意义，显示次数口径
        };
      })(),
      note: "日池 5 次 + 月池 20 次（拦截含双场景）",
    },
  ];

  const cards = [
    {
      label: "练习触墙",
      sub: "免费用户首次进入受限练习",
      times: trial?.times ?? 0,
      users: trial?.users ?? 0,
      icon: <Lock size={24} />,
      iconBg: "bg-amber-500/10 text-amber-500",
    },
    {
      label: "配额拦截",
      sub: "生词/评测免费额度用尽",
      times: quota?.times ?? 0,
      users: quota?.users ?? 0,
      icon: <ShieldAlert size={24} />,
      iconBg: "bg-red-500/10 text-red-500",
    },
    {
      label: "会员弹窗打开",
      sub: "用户看到升级引导",
      times: modal?.times ?? 0,
      users: modal?.users ?? 0,
      icon: <MousePointerClick size={24} />,
      iconBg: "bg-violet-500/10 text-violet-500",
    },
    {
      label: "新增订阅",
      sub: "周期内新开通会员",
      times: stats.newSubscriptions,
      users: stats.newSubscriptions,
      icon: <Crown size={24} />,
      iconBg: "bg-emerald-500/10 text-emerald-500",
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* 头部 */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-black text-base-content tracking-tight flex items-center gap-3">
            <div className="p-2 bg-primary-600 dark:bg-primary-400 text-primary-content rounded-xl">
              <TrendingUp size={24} />
            </div>
            转化分析
          </h1>
          <p className="text-base-content/60 mt-1 italic">
            会员转化漏斗：触墙 → 弹窗引导 → 订阅
          </p>
        </div>
        <div className="join shadow-sm">
          {[7, 30, 90].map((d) => (
            <Link
              key={d}
              href={`/admin/conversion?days=${d}`}
              className={`join-item btn btn-sm rounded-xl font-bold ${
                stats.days === d
                  ? "btn-primary"
                  : "btn-ghost bg-base-100 border-base-300"
              }`}
            >
              近 {d} 天
            </Link>
          ))}
        </div>
      </div>

      {/* 指标卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {cards.map((card) => (
          <div
            key={card.label}
            className="card bg-base-100 shadow-sm border border-base-200"
          >
            <div className="card-body flex-row items-center justify-between p-6">
              <div className="min-w-0">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                  {card.label}
                </p>
                <p className="text-3xl font-black mt-1">{card.times}</p>
                <p className="text-xs opacity-50 mt-1">
                  {card.users} 个独立用户 · {card.sub}
                </p>
              </div>
              <div className={`p-4 rounded-2xl shrink-0 ${card.iconBg}`}>
                {card.icon}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 多端访问与 Android App 下载统计 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6 space-y-6">
          <div>
            <h2 className="card-title text-base font-black">
              多端访问与 App 下载（近 {clientAnalytics.days} 天）
            </h2>
            <p className="text-xs opacity-50 mt-0.5">
              访问人数按登录用户 ID + 去重游客 IP 统计（同 IP
              已登录不重复计）；Android 下载已自动过滤断点续传分片
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-base-200 bg-base-200/30 p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                  Android 下载次数
                </p>
                <p className="text-3xl font-black mt-1">
                  {clientAnalytics.androidDownloads.total}
                </p>
                <p className="text-[11px] opacity-60 mt-1">
                  网页 {clientAnalytics.androidDownloads.bySource.web} · 应用内{" "}
                  {clientAnalytics.androidDownloads.bySource.inApp} · 独立{" "}
                  {clientAnalytics.androidDownloads.uniqueDevices}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                <Download size={22} />
              </div>
            </div>

            <div className="rounded-2xl border border-base-200 bg-base-200/30 p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                  Android 访问人数
                </p>
                <p className="text-3xl font-black mt-1">
                  {clientAnalytics.androidVisitors.total}
                </p>
                <p className="text-[11px] opacity-60 mt-1">
                  登录 {clientAnalytics.androidVisitors.users} · 游客{" "}
                  {clientAnalytics.androidVisitors.guests}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-orange-500/10 text-orange-600 dark:text-orange-400 shrink-0">
                <Smartphone size={22} />
              </div>
            </div>

            <div className="rounded-2xl border border-base-200 bg-base-200/30 p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                  微信小程序访问人数
                </p>
                <p className="text-3xl font-black mt-1">
                  {clientAnalytics.weappVisitors.total}
                </p>
                <p className="text-[11px] opacity-60 mt-1">
                  登录 {clientAnalytics.weappVisitors.users} · 游客{" "}
                  {clientAnalytics.weappVisitors.guests}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-green-500/10 text-green-600 dark:text-green-400 shrink-0">
                <MessageCircle size={22} />
              </div>
            </div>

            <div className="rounded-2xl border border-base-200 bg-base-200/30 p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                  网页端访问人数
                </p>
                <p className="text-3xl font-black mt-1">
                  {clientAnalytics.webVisitors.total}
                </p>
                <p className="text-[11px] opacity-60 mt-1">
                  登录 {clientAnalytics.webVisitors.users} · 游客{" "}
                  {clientAnalytics.webVisitors.guests}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0">
                <Globe size={22} />
              </div>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientAnalytics.dailyTrend} barGap={2}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="currentColor"
                  opacity={0.1}
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11 }}
                  width={32}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid rgba(128,128,128,0.2)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="androidDownloads"
                  name="Android 下载次数"
                  fill="#0ea5e9"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="androidVisitors"
                  name="Android 访问人数"
                  fill="#f97316"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="weappVisitors"
                  name="小程序访问人数"
                  fill="#22c55e"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 漏斗转化链 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6">
          <h2 className="card-title text-base font-black">
            转化链路（近 {stats.days} 天）
          </h2>
          <div className="flex flex-col md:flex-row items-stretch gap-4 mt-2">
            {[
              {
                label: "看到付费墙",
                value: (trial?.users ?? 0) + (quota?.users ?? 0),
                note: "触墙用户（含重复）",
              },
              {
                label: "打开会员弹窗",
                value: modal?.users ?? 0,
                note: `引导率 ${modal && (trial || quota) ? (((modal.users || 0) / Math.max(1, (trial?.users ?? 0) + (quota?.users ?? 0))) * 100).toFixed(1) : "—"}%`,
              },
              {
                label: "新开订阅",
                value: stats.newSubscriptions,
                note: `弹窗→订阅 ${modalToSub}%`,
              },
            ].map((step, i, arr) => (
              <React.Fragment key={step.label}>
                <div className="flex-1 rounded-2xl border border-base-200 bg-base-200/30 p-5 text-center">
                  <p className="text-xs font-bold opacity-50 uppercase tracking-widest">
                    {step.label}
                  </p>
                  <p className="text-2xl font-black mt-1">{step.value}</p>
                  <p className="text-[11px] opacity-50 mt-1">{step.note}</p>
                </div>
                {i < arr.length - 1 && (
                  <div className="hidden md:flex items-center opacity-30">
                    <ArrowRight size={20} />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
          <p className="text-xs opacity-40 mt-2">
            注：触墙用户数为试用触墙与配额拦截独立用户之和（个别用户可能同时命中两类，为近似上界）
          </p>
        </div>
      </div>

      {/* 获客来源分布（北极星：注册来源 × 留存）——公众号联动 T5 页面版 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6">
          <h2 className="card-title text-base font-black">
            获客来源分布（近 {stats.days} 天）
          </h2>
          <p className="text-xs opacity-50 -mt-2">
            北极星口径：各来源注册数 ×
            回访；扫码→注册率仅对小程序码来源（gzh_*）有意义
          </p>
          <div className="overflow-x-auto mt-2">
            <table className="table table-sm">
              <thead>
                <tr className="text-[11px] font-bold opacity-50 uppercase tracking-widest">
                  <th>来源</th>
                  <th className="text-right">扫码进入</th>
                  <th className="text-right">注册</th>
                  <th className="text-right">回访</th>
                  <th className="text-right">扫码→注册</th>
                </tr>
              </thead>
              <tbody>
                {acquisition.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center opacity-50 py-8">
                      周期内暂无注册与扫码记录
                    </td>
                  </tr>
                )}
                {acquisition.map((row) => {
                  const isScanSource = row.source.startsWith("gzh_");
                  const rate =
                    isScanSource && row.scans > 0
                      ? ((row.signups / row.scans) * 100).toFixed(1) + "%"
                      : "—";
                  return (
                    <tr key={row.source} className="hover:bg-base-200/30">
                      <td>
                        <span className="font-bold text-xs">
                          {row.source === ""
                            ? "未标注（自然 / 站外）"
                            : (ACQUISITION_LABELS[row.source] ?? row.source)}
                        </span>
                        {row.source !== "" && (
                          <span className="opacity-40 text-xs ml-2 font-mono">
                            {row.source}
                          </span>
                        )}
                      </td>
                      <td className="text-right font-black">
                        {row.scans || "—"}
                      </td>
                      <td className="text-right font-black">{row.signups}</td>
                      <td className="text-right opacity-70">{row.cameBack}</td>
                      <td className="text-right opacity-70">{rate}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs opacity-40 mt-2">
            回访 = 注册 1 小时后仍活跃（7 日留存的轻量近似，量级起来后升级
            cohort 口径）；扫码进入 = 小程序码带参访问（同一人多次进入计多次）
          </p>
        </div>
      </div>

      {/* [P3-d] 复习闭环子漏斗：句子收藏墙 / 复习评测墙 两条转化链，
          为 30 条、5 次两个配额参数的 A/B 调参提供数据闭环 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6">
          <h2 className="card-title text-base font-black">
            复习闭环子漏斗（近 {stats.days} 天）
          </h2>
          <p className="text-xs opacity-50 -mt-2">
            配额触墙 → 会员弹窗承接的按 source
            转化；订阅归因用上方全局口径（弹窗→订阅 {modalToSub}%）
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-2">
            {subFunnels.map((f) => {
              const wallTimes = f.wall?.times ?? 0;
              const modalTimes = f.modal?.times ?? 0;
              const guide =
                wallTimes > 0
                  ? ((modalTimes / wallTimes) * 100).toFixed(1)
                  : "—";
              return (
                <div
                  key={f.name}
                  className="rounded-2xl border border-base-200 bg-base-200/30 p-5"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-black">{f.name}</p>
                    <span className="text-[10px] opacity-50 font-bold">
                      {f.note}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-3">
                    <div className="flex-1 text-center">
                      <p className="text-2xl font-black">{wallTimes}</p>
                      <p className="text-[10px] opacity-50 font-bold mt-0.5">
                        配额拦截次数
                      </p>
                    </div>
                    <ArrowRight size={16} className="opacity-30 shrink-0" />
                    <div className="flex-1 text-center">
                      <p className="text-2xl font-black text-violet-500">
                        {modalTimes}
                      </p>
                      <p className="text-[10px] opacity-50 font-bold mt-0.5">
                        弹窗承接次数
                      </p>
                    </div>
                    <ArrowRight size={16} className="opacity-30 shrink-0" />
                    <div className="flex-1 text-center">
                      <p className="text-2xl font-black text-emerald-500">
                        {guide}%
                      </p>
                      <p className="text-[10px] opacity-50 font-bold mt-0.5">
                        承接率
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs opacity-40 mt-2">
            承接率 = 弹窗打开次数 /
            配额拦截次数（同一用户多次触墙计多次）；调参对照： 调整
            FREE_SENTENCE_LIMIT（30）或
            FREE_REVIEW_EVALUATIONS_PER_DAY（5）后按时间窗对比承接与订阅
          </p>
        </div>
      </div>

      {/* 趋势图 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6">
          <h2 className="card-title text-base font-black">每日事件趋势</h2>
          <div className="h-72 mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.trend} barGap={2}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="currentColor"
                  opacity={0.1}
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11 }}
                  width={32}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid rgba(128,128,128,0.2)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="TRIAL_REACHED"
                  name={EVENT_LABELS.TRIAL_REACHED}
                  fill={EVENT_COLORS.TRIAL_REACHED}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="PREMIUM_MODAL_OPEN"
                  name={EVENT_LABELS.PREMIUM_MODAL_OPEN}
                  fill={EVENT_COLORS.PREMIUM_MODAL_OPEN}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="QUOTA_BLOCKED"
                  name={EVENT_LABELS.QUOTA_BLOCKED}
                  fill={EVENT_COLORS.QUOTA_BLOCKED}
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 全年流量热力图：在线/注册为流量背景指标，置于事件趋势之后；
          固定滚动 365 天窗口（北京时区），不受上方 days 筛选影响 */}
      <div className="card bg-base-100 border border-base-200 shadow-sm">
        <div className="card-body p-6">
          <h2 className="card-title text-base font-black">
            全年在线 / 注册热力图
          </h2>
          <p className="text-xs opacity-50 -mt-2">
            近 365 天（{yearTraffic.startDate} ~ {yearTraffic.endDate}
            ，北京时区）
          </p>
          <div className="mt-3 space-y-6">
            <div>
              <p className="text-sm font-bold mb-2">
                在线 · 登录用户
                <span className="text-xs font-normal opacity-50 ml-2">
                  每日登录访问的独立用户（按账号去重）
                </span>
              </p>
              <YearHeatmap
                days={yearTraffic.days.map((d) => ({
                  date: d.date,
                  value: d.onlineUsers,
                }))}
                levels={HEATMAP_PRIMARY_LEVELS}
              />
            </div>
            <div>
              <p className="text-sm font-bold mb-2">
                在线 · 游客
                <span className="text-xs font-normal opacity-50 ml-2">
                  每日未登录访问的独立 IP（当日与登录用户同 IP
                  的已并入登录用户）
                </span>
              </p>
              <YearHeatmap
                days={yearTraffic.days.map((d) => ({
                  date: d.date,
                  value: d.onlineGuests,
                }))}
                levels={HEATMAP_ACCENT_LEVELS}
              />
            </div>
            <div>
              <p className="text-sm font-bold mb-2">
                注册人数
                <span className="text-xs font-normal opacity-50 ml-2">
                  每日新注册用户数
                </span>
              </p>
              <YearHeatmap
                days={yearTraffic.days.map((d) => ({
                  date: d.date,
                  value: d.registrations,
                }))}
                levels={HEATMAP_INFO_LEVELS}
              />
            </div>
          </div>
          <p className="text-xs opacity-40 mt-2">
            注：同一天内游客与登录用户 IP
            相同的视为同一人（先浏览后登录），只计入登录用户；游客按 IP
            去重，同一出口 IP 多设备会被合并，为近似值。小程序访问（wxapp/
            前缀路径，经 /api/track-visit 上报）与 Web 访问同口径计入在线统计
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* 来源分布 */}
        <div className="card bg-base-100 border border-base-200 shadow-sm xl:col-span-2">
          <div className="card-body p-6">
            <h2 className="card-title text-base font-black">触发来源分布</h2>
            <div className="overflow-x-auto mt-2">
              <table className="table table-sm">
                <thead>
                  <tr className="text-[11px] font-bold opacity-50 uppercase tracking-widest">
                    <th>事件 / 来源</th>
                    <th className="text-right">次数</th>
                    <th className="text-right">用户</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.sources.length === 0 && (
                    <tr>
                      <td colSpan={3} className="text-center opacity-50 py-8">
                        周期内暂无事件
                      </td>
                    </tr>
                  )}
                  {stats.sources.map((row) => (
                    <tr
                      key={`${row.eventType}-${row.source}`}
                      className="hover:bg-base-200/30"
                    >
                      <td>
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-2"
                          style={{
                            background: EVENT_COLORS[row.eventType] ?? "#999",
                          }}
                        />
                        <span className="font-bold text-xs">
                          {EVENT_LABELS[row.eventType] ?? row.eventType}
                        </span>
                        <span className="opacity-50 text-xs ml-2">
                          {SOURCE_LABELS[row.source] ?? row.source}
                        </span>
                      </td>
                      <td className="text-right font-black">{row.times}</td>
                      <td className="text-right opacity-70">{row.users}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 最近事件 */}
        <div className="card bg-base-100 border border-base-200 shadow-sm xl:col-span-3">
          <div className="card-body p-6">
            <h2 className="card-title text-base font-black">最近 50 条事件</h2>
            <div className="overflow-x-auto mt-2">
              <table className="table table-sm">
                <thead>
                  <tr className="text-[11px] font-bold opacity-50 uppercase tracking-widest">
                    <th>时间</th>
                    <th>用户</th>
                    <th>事件</th>
                    <th>来源</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recent.length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-center opacity-50 py-8">
                        暂无事件
                      </td>
                    </tr>
                  )}
                  {stats.recent.map((ev) => (
                    <tr key={ev.id} className="hover:bg-base-200/30">
                      <td className="font-mono text-[11px] opacity-70 whitespace-nowrap">
                        {format(new Date(ev.createdAt), "MM-dd HH:mm")}
                      </td>
                      <td className="text-xs">
                        {ev.nickname ??
                          ev.email?.split("@")[0] ??
                          (ev.userid ? (
                            <span className="opacity-40">
                              {ev.userid.slice(0, 8)}…
                            </span>
                          ) : (
                            <span className="opacity-40 italic">未登录</span>
                          ))}
                      </td>
                      <td>
                        <span
                          className="badge badge-sm border-none font-bold text-white"
                          style={{
                            background: EVENT_COLORS[ev.eventType] ?? "#999",
                          }}
                        >
                          {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                        </span>
                      </td>
                      <td className="text-xs opacity-60">
                        {SOURCE_LABELS[ev.source ?? "unknown"] ?? ev.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
