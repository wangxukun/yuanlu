import Redis from "ioredis";

const globalForRedis = globalThis as unknown as {
  __yuanluRedis?: Redis | null;
  __yuanluRedisInitialized?: boolean;
};

const ERROR_LOG_INTERVAL_MS = 60_000;

function isBuildOrCi(): boolean {
  return Boolean(process.env.CI || process.env.npm_lifecycle_event === "build");
}

function createRedisClient(): Redis | null {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) {
    return null;
  }

  const client = new Redis(redisUrl, {
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 1,
    // Reject commands immediately while disconnected so callers fall back
    // without blocking user requests in the offline queue.
    enableOfflineQueue: false,
    lazyConnect: isBuildOrCi(),
    retryStrategy(times) {
      return Math.min(times * 500, 30_000);
    },
  });

  let lastErrorLogAt = 0;
  client.on("error", (err) => {
    if (isBuildOrCi()) {
      return;
    }
    const now = Date.now();
    if (now - lastErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
      lastErrorLogAt = now;
      console.error("[Redis Error]", err.message);
    }
  });

  return client;
}

if (!globalForRedis.__yuanluRedisInitialized) {
  globalForRedis.__yuanluRedis = createRedisClient();
  globalForRedis.__yuanluRedisInitialized = true;
}

export const redis: Redis | null = globalForRedis.__yuanluRedis ?? null;

/**
 * Returns the shared Redis client only when its connection is ready.
 * Callers should treat null as "Redis unavailable" and use their fallback.
 */
export function getReadyRedis(): Redis | null {
  if (!redis || redis.status !== "ready") {
    return null;
  }
  return redis;
}

export default redis;
