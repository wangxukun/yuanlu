import { Metadata } from "next";
import { auth } from "@/auth";
import ClaimClient from "./ClaimClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "认领 B 站听力体检档案 | 远路播客",
  description:
    "输入 6 位学习档案码，一键同步你的 B 站英语听力性能体检画像、收藏原句与专属定制精听清单。",
};

interface ClaimPageProps {
  searchParams: Promise<{ code?: string }>;
}

export default async function ClaimPage({ searchParams }: ClaimPageProps) {
  const [session, resolvedParams] = await Promise.all([auth(), searchParams]);
  const initialCode =
    typeof resolvedParams.code === "string" ? resolvedParams.code.trim() : "";

  return (
    <ClaimClient
      initialCode={initialCode}
      isLoggedIn={Boolean(session?.user?.userid)}
      userNickname={session?.user?.nickname ?? null}
    />
  );
}
