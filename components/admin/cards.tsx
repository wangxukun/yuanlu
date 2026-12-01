import {
  ArrowDownTrayIcon,
  BanknotesIcon,
  ClockIcon,
  DevicePhoneMobileIcon,
  UserGroupIcon,
  InboxIcon,
  MicrophoneIcon,
  ChatBubbleLeftRightIcon,
} from "@heroicons/react/24/outline";
import { sourceSerif } from "@/components/fonts";
import { fetchOnlineUsers } from "@/lib/data";
import { statsService } from "@/core/stats/stats.service";
import { clientAnalyticsService } from "@/core/stats/client-analytics.service";

const iconMap = {
  onlineUser: BanknotesIcon,
  registrationUser: UserGroupIcon,
  vip: ClockIcon,
  audios: InboxIcon,
  podcast: MicrophoneIcon,
  androidDownload: ArrowDownTrayIcon,
  androidVisitors: DevicePhoneMobileIcon,
  weappVisitors: ChatBubbleLeftRightIcon,
};

export default async function CardWrapper() {
  const [
    { numberOfOnlineUsers },
    { podcastCount, episodeCount },
    { totalUsers, vipUsers },
    clientStats,
  ] = await Promise.all([
    fetchOnlineUsers(),
    statsService.getGlobalContentStats(),
    statsService.getGlobalUserStats(),
    clientAnalyticsService.getClientOverviewStats(),
  ]);

  return (
    <>
      <Card title="播客合计" value={podcastCount} type="podcast" />
      <Card title="音频合计" value={episodeCount} type="audios" />
      <Card title="在线人数" value={numberOfOnlineUsers} type="onlineUser" />
      <Card title="注册人数" value={totalUsers} type="registrationUser" />
      <Card title="会员人数" value={vipUsers} type="vip" />
      <Card
        title="Android 下载次数"
        value={clientStats.androidDownloadsTotal}
        subtitle={`今日 +${clientStats.androidDownloadsToday}`}
        type="androidDownload"
      />
      <Card
        title="Android 访问人数"
        value={clientStats.androidVisitorsTotal}
        subtitle={`今日 ${clientStats.androidVisitorsToday} 人`}
        type="androidVisitors"
      />
      <Card
        title="小程序访问人数"
        value={clientStats.weappVisitorsTotal}
        subtitle={`今日 ${clientStats.weappVisitorsToday} 人`}
        type="weappVisitors"
      />
    </>
  );
}

export function Card({
  title,
  value,
  subtitle,
  type,
}: {
  title: string;
  value: number | string;
  subtitle?: string;
  type:
    | "onlineUser"
    | "registrationUser"
    | "vip"
    | "audios"
    | "podcast"
    | "androidDownload"
    | "androidVisitors"
    | "weappVisitors";
}) {
  const Icon = iconMap[type];

  return (
    <div className="rounded-xl bg-ink-50 p-2 shadow-xs">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center">
          {Icon ? <Icon className="h-5 w-5 text-ink-700" /> : null}
          <h3 className="ml-2 text-sm font-medium">{title}</h3>
        </div>
        {subtitle ? (
          <span className="text-xs font-medium text-ink-500">{subtitle}</span>
        ) : null}
      </div>
      <p
        className={`${sourceSerif.className}
          truncate rounded-xl bg-white px-4 py-8 text-center text-2xl`}
      >
        {value}
      </p>
    </div>
  );
}
