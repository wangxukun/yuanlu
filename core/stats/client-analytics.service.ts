import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  chinaMidnightInstant,
  chinaToday,
  subUTCDays,
} from "@/core/utils/china-date";

export interface ClientOverviewStats {
  androidDownloadsTotal: number;
  androidDownloadsToday: number;
  androidVisitorsTotal: number;
  androidVisitorsToday: number;
  weappVisitorsTotal: number;
  weappVisitorsToday: number;
}

export interface PlatformVisitorSummary {
  total: number;
  users: number;
  guests: number;
}

export interface ClientDailyTrendPoint {
  date: string; // MM-dd
  isoDate: string; // yyyy-MM-dd (Asia/Shanghai)
  androidVisitors: number;
  weappVisitors: number;
  androidDownloads: number;
}

export interface ClientPeriodAnalytics {
  days: number;
  androidDownloads: {
    total: number;
    uniqueDevices: number;
    bySource: {
      web: number;
      inApp: number;
      direct: number;
    };
  };
  androidVisitors: PlatformVisitorSummary;
  weappVisitors: PlatformVisitorSummary;
  webVisitors: PlatformVisitorSummary;
  dailyTrend: ClientDailyTrendPoint[];
}

interface PlatformUvRow {
  platform: string;
  users: number;
  guests: number;
}

interface DailyPlatformUvRow {
  day: string;
  platform: string;
  visitors: number;
}

/**
 * Query deduplicated visitor counts per platform (android / wxapp / web).
 * Deduplication matches getYearTrafficHeatmap:
 * - Logged-in users: DISTINCT userid
 * - Guests: DISTINCT normalized IP excluding IPs that also logged in within the same scope
 */
async function queryPlatformUv(since?: Date): Promise<PlatformUvRow[]> {
  const whereClause = since
    ? Prisma.sql`WHERE "createAt" >= ${since}`
    : Prisma.empty;

  return prisma.$queryRaw<PlatformUvRow[]>(Prisma.sql`
    WITH scoped AS (
      SELECT
        CASE
          WHEN "path" LIKE 'android/%' THEN 'android'
          WHEN "path" LIKE 'wxapp/%' THEN 'wxapp'
          ELSE 'web'
        END AS platform,
        "userid",
        regexp_replace("ip", '^::ffff:', '') AS "ip"
      FROM "VisitorLog"
      ${whereClause}
    ),
    user_agg AS (
      SELECT platform, COUNT(DISTINCT "userid")::int AS users
      FROM scoped
      WHERE "userid" IS NOT NULL
      GROUP BY platform
    ),
    guest_ips AS (
      SELECT DISTINCT platform, "ip"
      FROM scoped
      WHERE "userid" IS NULL AND "ip" IS NOT NULL
    ),
    logged_ips AS (
      SELECT DISTINCT platform, "ip"
      FROM scoped
      WHERE "userid" IS NOT NULL AND "ip" IS NOT NULL
    ),
    guest_agg AS (
      SELECT g.platform, COUNT(*)::int AS guests
      FROM guest_ips g
      LEFT JOIN logged_ips l
        ON l.platform = g.platform AND l.ip = g.ip
      WHERE l.ip IS NULL
      GROUP BY g.platform
    )
    SELECT
      COALESCE(u.platform, g.platform) AS platform,
      COALESCE(u.users, 0)::int AS users,
      COALESCE(g.guests, 0)::int AS guests
    FROM user_agg u
    FULL OUTER JOIN guest_agg g ON g.platform = u.platform
  `);
}

function pickPlatformSummary(
  rows: PlatformUvRow[],
  platform: "android" | "wxapp" | "web",
): PlatformVisitorSummary {
  const row = rows.find((r) => r.platform === platform);
  const users = row?.users ?? 0;
  const guests = row?.guests ?? 0;
  return { total: users + guests, users, guests };
}

function toChinaIsoDate(date: Date): string {
  const china = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const y = china.getUTCFullYear();
  const m = String(china.getUTCMonth() + 1).padStart(2, "0");
  const d = String(china.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const clientAnalyticsService = {
  /**
   * Overview stats for /admin dashboard cards (cumulative + today in Asia/Shanghai).
   */
  async getClientOverviewStats(): Promise<ClientOverviewStats> {
    const todayStart = chinaMidnightInstant(chinaToday());

    const [
      androidDownloadsTotal,
      androidDownloadsToday,
      allPlatformRows,
      todayPlatformRows,
    ] = await Promise.all([
      prisma.conversion_events.count({
        where: { eventType: "ANDROID_APP_DOWNLOAD" },
      }),
      prisma.conversion_events.count({
        where: {
          eventType: "ANDROID_APP_DOWNLOAD",
          createdAt: { gte: todayStart },
        },
      }),
      queryPlatformUv(),
      queryPlatformUv(todayStart),
    ]);

    const androidAll = pickPlatformSummary(allPlatformRows, "android");
    const androidToday = pickPlatformSummary(todayPlatformRows, "android");
    const weappAll = pickPlatformSummary(allPlatformRows, "wxapp");
    const weappToday = pickPlatformSummary(todayPlatformRows, "wxapp");

    return {
      androidDownloadsTotal,
      androidDownloadsToday,
      androidVisitorsTotal: androidAll.total,
      androidVisitorsToday: androidToday.total,
      weappVisitorsTotal: weappAll.total,
      weappVisitorsToday: weappToday.total,
    };
  },

  /**
   * Period analytics (7 / 30 / 90 days) + daily trend for /admin/conversion.
   */
  async getClientPeriodAnalytics(days = 30): Promise<ClientPeriodAnalytics> {
    const periodDays = [7, 30, 90].includes(days) ? days : 30;
    const endDay = chinaToday();
    const startDay = subUTCDays(endDay, periodDays - 1);
    const since = chinaMidnightInstant(startDay);

    const [platformRows, dailyVisitorRows, downloadEvents] = await Promise.all([
      queryPlatformUv(since),
      prisma.$queryRaw<DailyPlatformUvRow[]>(Prisma.sql`
        WITH daily AS (
          SELECT
            to_char("createAt" AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS day,
            CASE
              WHEN "path" LIKE 'android/%' THEN 'android'
              WHEN "path" LIKE 'wxapp/%' THEN 'wxapp'
              ELSE 'web'
            END AS platform,
            "userid",
            regexp_replace("ip", '^::ffff:', '') AS "ip"
          FROM "VisitorLog"
          WHERE "createAt" >= ${since}
            AND ("path" LIKE 'android/%' OR "path" LIKE 'wxapp/%')
        ),
        user_agg AS (
          SELECT day, platform, COUNT(DISTINCT "userid")::int AS users
          FROM daily
          WHERE "userid" IS NOT NULL
          GROUP BY day, platform
        ),
        guest_ips AS (
          SELECT DISTINCT day, platform, "ip"
          FROM daily
          WHERE "userid" IS NULL AND "ip" IS NOT NULL
        ),
        logged_ips AS (
          SELECT DISTINCT day, platform, "ip"
          FROM daily
          WHERE "userid" IS NOT NULL AND "ip" IS NOT NULL
        ),
        guest_agg AS (
          SELECT g.day, g.platform, COUNT(*)::int AS guests
          FROM guest_ips g
          LEFT JOIN logged_ips l
            ON l.day = g.day AND l.platform = g.platform AND l.ip = g.ip
          WHERE l.ip IS NULL
          GROUP BY g.day, g.platform
        )
        SELECT
          COALESCE(u.day, g.day) AS day,
          COALESCE(u.platform, g.platform) AS platform,
          (COALESCE(u.users, 0) + COALESCE(g.guests, 0))::int AS visitors
        FROM user_agg u
        FULL OUTER JOIN guest_agg g
          ON g.day = u.day AND g.platform = u.platform
      `),
      prisma.conversion_events.findMany({
        where: {
          eventType: "ANDROID_APP_DOWNLOAD",
          createdAt: { gte: since },
        },
        select: {
          source: true,
          userid: true,
          metadata: true,
          createdAt: true,
        },
      }),
    ]);

    const bySource = { web: 0, inApp: 0, direct: 0 };
    const uniqueDeviceKeys = new Set<string>();
    const dailyDownloads = new Map<string, number>();

    for (const ev of downloadEvents) {
      if (ev.source === "web" || ev.source === "web_download") {
        bySource.web += 1;
      } else if (ev.source === "in_app" || ev.source === "in_app_update") {
        bySource.inApp += 1;
      } else {
        bySource.direct += 1;
      }

      const meta =
        ev.metadata && typeof ev.metadata === "object"
          ? (ev.metadata as Record<string, unknown>)
          : null;
      const ip = typeof meta?.ip === "string" && meta.ip ? meta.ip : "";
      const key = ev.userid ? `u:${ev.userid}` : ip ? `ip:${ip}` : "";
      if (key) uniqueDeviceKeys.add(key);

      const iso = toChinaIsoDate(ev.createdAt);
      dailyDownloads.set(iso, (dailyDownloads.get(iso) ?? 0) + 1);
    }

    const dailyAndroidMap = new Map<string, number>();
    const dailyWeappMap = new Map<string, number>();
    for (const row of dailyVisitorRows) {
      if (row.platform === "android") {
        dailyAndroidMap.set(row.day, row.visitors);
      } else if (row.platform === "wxapp") {
        dailyWeappMap.set(row.day, row.visitors);
      }
    }

    const dailyTrend: ClientDailyTrendPoint[] = [];
    const cursor = new Date(startDay);
    for (let i = 0; i < periodDays; i++) {
      const iso = cursor.toISOString().slice(0, 10);
      dailyTrend.push({
        date: `${iso.slice(5, 7)}-${iso.slice(8, 10)}`,
        isoDate: iso,
        androidVisitors: dailyAndroidMap.get(iso) ?? 0,
        weappVisitors: dailyWeappMap.get(iso) ?? 0,
        androidDownloads: dailyDownloads.get(iso) ?? 0,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return {
      days: periodDays,
      androidDownloads: {
        total: downloadEvents.length,
        uniqueDevices: uniqueDeviceKeys.size,
        bySource,
      },
      androidVisitors: pickPlatformSummary(platformRows, "android"),
      weappVisitors: pickPlatformSummary(platformRows, "wxapp"),
      webVisitors: pickPlatformSummary(platformRows, "web"),
      dailyTrend,
    };
  },
};
