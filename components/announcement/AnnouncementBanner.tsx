"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Megaphone, X } from "lucide-react";

// Give each announcement a new ID so dismissing an earlier one won't hide it.
const ANNOUNCEMENT_ENABLED = true;

const ANNOUNCEMENT = {
  id: "android-free-listening-2026-12",
  text: "登录远路播客 Android 版，即可免费收听公开剧集、逐句精听和听写。",
  cta: "下载与安装说明 →",
  href: "/download",
};
const STORAGE_KEY = "yuanlu:announcement-dismissed";

export default function AnnouncementBanner() {
  const [visible, setVisible] = useState(ANNOUNCEMENT_ENABLED);

  // SSR 恒渲染(游客无闪跳),挂载后按 localStorage 隐藏已关闭者
  useEffect(() => {
    if (localStorage.getItem(STORAGE_KEY) === ANNOUNCEMENT.id) {
      setVisible(false);
    }
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, ANNOUNCEMENT.id);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="w-full bg-primary-600 dark:bg-primary-700 text-white text-sm">
      <div className="container mx-auto pl-4 pr-10 sm:px-10 py-2 flex items-center justify-center gap-2 relative">
        <Megaphone className="w-4 h-4 shrink-0" />
        <Link
          href={ANNOUNCEMENT.href}
          className="min-w-0 py-0.5 hover:underline"
        >
          {ANNOUNCEMENT.text}
          <span className="ml-1 inline-block font-bold whitespace-nowrap">
            {ANNOUNCEMENT.cta}
          </span>
        </Link>
        <button
          onClick={dismiss}
          aria-label="关闭公告"
          className="absolute right-2 p-1 rounded-lg hover:bg-white/20 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
