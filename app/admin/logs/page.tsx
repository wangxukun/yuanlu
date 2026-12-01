import {
  getVisitorLogs,
  type VisitorPlatformFilter,
} from "@/lib/actions/log-actions";
import VisitorLogsClient from "./VisitorLogsClient";

const VALID_PLATFORMS = new Set<VisitorPlatformFilter>([
  "all",
  "web",
  "wxapp",
  "android",
]);

export default async function AccessLogsPage(props: {
  searchParams?: Promise<{ page?: string; platform?: string }>;
}) {
  const searchParams = await props.searchParams;
  const currentPage = Math.max(1, Number(searchParams?.page) || 1);
  const rawPlatform = (searchParams?.platform ||
    "all") as VisitorPlatformFilter;
  const platform: VisitorPlatformFilter = VALID_PLATFORMS.has(rawPlatform)
    ? rawPlatform
    : "all";

  // 获取数据 (由 Server Action 处理权限校验和 OSS 签名)
  const { logs, total, totalPages } = await getVisitorLogs(
    currentPage,
    20,
    platform,
  );

  return (
    <div className="p-4 md:p-8 max-w-[1600px] mx-auto min-h-screen bg-base-200/20">
      <VisitorLogsClient
        initialLogs={logs}
        total={total}
        totalPages={totalPages}
        currentPage={currentPage}
        platform={platform}
      />
    </div>
  );
}
