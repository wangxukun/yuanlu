"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";

interface PreviewSlide {
  src: string;
  title: string;
  subtitle: string;
}

const PREVIEW_SLIDES: PreviewSlide[] = [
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

export default function AppPreviewGallery() {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveIndex(null);
      } else if (e.key === "ArrowLeft") {
        setActiveIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + PREVIEW_SLIDES.length) % PREVIEW_SLIDES.length,
        );
      } else if (e.key === "ArrowRight") {
        setActiveIndex((prev) =>
          prev === null ? null : (prev + 1) % PREVIEW_SLIDES.length,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex]);

  const activeSlide = activeIndex !== null ? PREVIEW_SLIDES[activeIndex] : null;

  return (
    <section className="space-y-6">
      <div className="text-center space-y-1.5">
        <h2 className="text-xl font-bold text-ink-900 dark:text-ink-100">
          真机界面预览
        </h2>
        <p className="text-xs sm:text-sm text-ink-500 dark:text-ink-400">
          点击任意手机画面可放大查看细节
        </p>
      </div>

      {/* 移动端横向吸附滑动，桌面端 4 列平铺 */}
      <div className="flex lg:grid lg:grid-cols-4 gap-5 lg:gap-6 overflow-x-auto lg:overflow-visible snap-x snap-mandatory pb-4 lg:pb-0 -mx-4 px-6 lg:mx-0 lg:px-0 no-scrollbar">
        {PREVIEW_SLIDES.map((slide, index) => (
          <div
            key={slide.src}
            className="snap-center shrink-0 w-[228px] sm:w-[244px] lg:w-auto flex flex-col items-center group"
          >
            <button
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={`放大预览：${slide.title}`}
              className="relative w-full rounded-[2rem] bg-ink-900 dark:bg-ink-950 p-[7px] shadow-lg ring-1 ring-ink-900/15 dark:ring-white/15 transition-all duration-300 group-hover:-translate-y-1.5 group-hover:shadow-xl cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-primary-500"
            >
              {/* 顶部听筒微条 */}
              <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-white/20" />

              {/* 手机内屏 */}
              <div className="relative overflow-hidden rounded-[1.5rem] bg-white aspect-[9/19.5]">
                <img
                  src={slide.src}
                  alt={slide.title}
                  loading="lazy"
                  className="w-full h-full object-cover object-top"
                />
                {/* 悬停放大角标 */}
                <div className="absolute inset-0 bg-ink-950/0 group-hover:bg-ink-950/15 transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-ink-900/80 text-white text-[11px] font-medium backdrop-blur-xs">
                    <ZoomIn className="w-3.5 h-3.5" />
                    放大查看
                  </span>
                </div>
              </div>

              {/* 底部指示条 */}
              <div className="mx-auto mt-1.5 h-1 w-14 rounded-full bg-white/20" />
            </button>

            <div className="mt-4 text-center px-1">
              <h3 className="text-sm font-bold text-ink-900 dark:text-ink-100">
                {slide.title}
              </h3>
              <p className="text-xs text-ink-500 dark:text-ink-400 mt-1 leading-relaxed">
                {slide.subtitle}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* 点击放大 Lightbox 弹层 */}
      {activeSlide && activeIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          onClick={() => setActiveIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label={activeSlide.title}
        >
          <button
            type="button"
            onClick={() => setActiveIndex(null)}
            aria-label="关闭预览"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveIndex(
                (activeIndex - 1 + PREVIEW_SLIDES.length) %
                  PREVIEW_SLIDES.length,
              );
            }}
            aria-label="上一张"
            className="absolute left-3 sm:left-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div
            className="flex flex-col items-center gap-4 max-h-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rounded-[2.25rem] bg-ink-900 p-2.5 shadow-2xl ring-1 ring-white/20">
              <div className="mx-auto mb-1.5 h-1 w-12 rounded-full bg-white/20" />
              <div className="overflow-hidden rounded-[1.75rem] bg-white max-h-[74vh] aspect-[9/19.5]">
                <img
                  src={activeSlide.src}
                  alt={activeSlide.title}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="mx-auto mt-1.5 h-1 w-16 rounded-full bg-white/20" />
            </div>

            <div className="text-center text-white space-y-1">
              <p className="text-base font-bold">
                {activeSlide.title}
                <span className="ml-2 text-xs font-normal text-white/60">
                  {activeIndex + 1} / {PREVIEW_SLIDES.length}
                </span>
              </p>
              <p className="text-xs text-white/75">{activeSlide.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveIndex((activeIndex + 1) % PREVIEW_SLIDES.length);
            }}
            aria-label="下一张"
            className="absolute right-3 sm:right-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      )}
    </section>
  );
}
