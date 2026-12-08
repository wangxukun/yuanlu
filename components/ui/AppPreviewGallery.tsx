"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";

export interface PreviewSlide {
  src: string;
  title: string;
  subtitle: string;
}

export default function AppPreviewGallery({
  heading = "真机界面预览",
  slides,
}: {
  heading?: string;
  slides: readonly PreviewSlide[];
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const slideCount = slides.length;

  useEffect(() => {
    if (activeIndex === null) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + slideCount) % slideCount,
        );
      } else if (e.key === "ArrowRight") {
        setActiveIndex((prev) =>
          prev === null ? null : (prev + 1) % slideCount,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, slideCount]);

  const activeSlide = activeIndex !== null ? slides[activeIndex] : null;

  return (
    <section className="flex flex-col gap-6">
      <div className="text-center space-y-1.5">
        <h2 className="text-xl font-bold text-ink-900 dark:text-ink-100">
          {heading}
        </h2>
        <p className="text-xs sm:text-sm text-ink-500 dark:text-ink-400">
          点击任意手机画面可放大查看细节
        </p>
      </div>

      {/* 移动端横向吸附滑动，桌面端 4 列平铺 */}
      <div className="flex lg:grid lg:grid-cols-4 gap-5 lg:gap-6 overflow-x-auto lg:overflow-visible snap-x snap-mandatory pb-4 lg:pb-0 -mx-4 px-6 lg:mx-0 lg:px-0 no-scrollbar">
        {slides.map((slide, index) => (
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
        <dialog
          ref={dialogRef}
          className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-black/85 backdrop-blur-sm open:flex items-center justify-center p-4 sm:p-6"
          aria-label={activeSlide.title}
          onClose={() => setActiveIndex(null)}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="关闭预览"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveIndex((activeIndex - 1 + slideCount) % slideCount);
            }}
            aria-label="上一张"
            className="absolute left-3 sm:left-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="flex flex-col items-center gap-4 max-h-full">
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
                  {activeIndex + 1} / {slideCount}
                </span>
              </p>
              <p className="text-xs text-white/75">{activeSlide.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveIndex((activeIndex + 1) % slideCount);
            }}
            aria-label="下一张"
            className="absolute right-3 sm:right-6 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </dialog>
      )}
    </section>
  );
}
