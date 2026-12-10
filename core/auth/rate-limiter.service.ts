// core/auth/rate-limiter.service.ts
import type Redis from "ioredis";
import redis, { getReadyRedis } from "@/lib/redis";
import {
  MemoryRateLimitStore,
  SmsRateLimiter,
  type RateLimitBatchOp,
  type RateLimitStore,
  type SmsSendRateLimitResult,
} from "./rate-limiter.core";

const FALLBACK_LOG_INTERVAL_MS = 60_000;

const globalForSmsRateLimiter = globalThis as unknown as {
  __yuanluSmsRateLimiter?: SmsRateLimiter;
};

function createRedisRateLimitStore(client: Redis): RateLimitStore {
  return {
    async getMany(keys: readonly string[]): Promise<(string | null)[]> {
      if (keys.length === 0) return [];
      return client.mget(...keys);
    },

    async get(key: string): Promise<string | null> {
      return client.get(key);
    },

    async applyBatch(ops: readonly RateLimitBatchOp[]): Promise<void> {
      if (ops.length === 0) return;
      const multi = client.multi();
      for (const item of ops) {
        if (item.op === "setEx") {
          multi.set(item.key, item.value, "EX", item.ttlSeconds);
        } else {
          multi.incr(item.key);
          multi.expire(item.key, item.ttlSeconds, "NX");
        }
      }
      const results = await multi.exec();
      if (!results) {
        throw new Error("Redis transaction aborted");
      }
      for (const [err] of results) {
        if (err) {
          throw err;
        }
      }
    },

    async del(key: string): Promise<void> {
      await client.del(key);
    },
  };
}

function getSharedRateLimiter(): SmsRateLimiter {
  if (globalForSmsRateLimiter.__yuanluSmsRateLimiter) {
    return globalForSmsRateLimiter.__yuanluSmsRateLimiter;
  }

  let lastFallbackLogAt = 0;
  const fallbackStore = new MemoryRateLimitStore();

  const limiter = new SmsRateLimiter({
    getPrimary: () => {
      const readyClient = getReadyRedis();
      return readyClient ? createRedisRateLimitStore(readyClient) : null;
    },
    fallback: fallbackStore,
    cooldownMs: 30_000,
    onFallback: (reason, error) => {
      const now = Date.now();
      if (now - lastFallbackLogAt < FALLBACK_LOG_INTERVAL_MS) {
        return;
      }
      lastFallbackLogAt = now;
      const detail =
        error instanceof Error ? error.message : String(error ?? "");
      console.warn(
        `[SMS RateLimiter] Redis ${reason}; using in-memory fallback.${detail ? ` (${detail})` : ""}`,
      );
    },
  });

  if (redis) {
    redis.on("ready", () => {
      limiter.resetCooldown();
    });
  }

  globalForSmsRateLimiter.__yuanluSmsRateLimiter = limiter;
  return limiter;
}

export class RateLimiterService {
  /**
   * Progressive anti-abuse check before sending an SMS verification code.
   */
  public static async checkSmsSendRateLimit(
    phone: string,
    ip: string,
  ): Promise<SmsSendRateLimitResult> {
    return getSharedRateLimiter().checkSmsSendRateLimit(phone, ip);
  }

  /**
   * Record counters after a successful SMS send.
   */
  public static async recordSmsSend(phone: string, ip: string): Promise<void> {
    return getSharedRateLimiter().recordSmsSend(phone, ip);
  }

  /**
   * Check SMS verification brute-force limit (locked for 30m after 5 failures).
   */
  public static async checkVerifyAttemptLimit(phone: string): Promise<boolean> {
    return getSharedRateLimiter().checkVerifyAttemptLimit(phone);
  }

  /**
   * Increment verification failure counter.
   */
  public static async incrementVerifyFailCount(phone: string): Promise<void> {
    return getSharedRateLimiter().incrementVerifyFailCount(phone);
  }

  /**
   * Reset verification failure counter after successful verification.
   */
  public static async resetVerifyFailCount(phone: string): Promise<void> {
    return getSharedRateLimiter().resetVerifyFailCount(phone);
  }
}
