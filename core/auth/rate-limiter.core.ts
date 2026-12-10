// core/auth/rate-limiter.core.ts
// Pure SMS rate-limiting logic with primary/fallback storage support.
// Keeps the exact progressive anti-abuse rules while allowing graceful fallback
// to an in-process bounded TTL store when Redis is unavailable or errors out.

export type RateLimitBatchOp =
  | { op: "setEx"; key: string; value: string; ttlSeconds: number }
  | { op: "incrWithTtl"; key: string; ttlSeconds: number };

export interface RateLimitStore {
  getMany(keys: readonly string[]): Promise<(string | null)[]>;
  get(key: string): Promise<string | null>;
  applyBatch(ops: readonly RateLimitBatchOp[]): Promise<void>;
  del(key: string): Promise<void>;
}

export interface SmsSendRateLimitResult {
  allowed: boolean;
  requireCaptcha: boolean;
  reason?: string;
}

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

export interface MemoryRateLimitStoreOptions {
  now?: () => number;
  maxEntries?: number;
}

/**
 * Bounded in-memory TTL store matching Redis INCR + EXPIRE NX fixed-window semantics.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, MemoryEntry>();
  private readonly now: () => number;
  private readonly maxEntries: number;

  constructor(options: MemoryRateLimitStoreOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.maxEntries = options.maxEntries ?? 50_000;
  }

  public async get(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  public async getMany(keys: readonly string[]): Promise<(string | null)[]> {
    const now = this.now();
    return keys.map((key) => {
      const entry = this.entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
        return null;
      }
      return entry.value;
    });
  }

  public async applyBatch(ops: readonly RateLimitBatchOp[]): Promise<void> {
    const now = this.now();
    for (const item of ops) {
      if (item.op === "setEx") {
        // Refresh insertion order so eviction targets oldest entries first.
        this.entries.delete(item.key);
        this.entries.set(item.key, {
          value: item.value,
          expiresAt: now + item.ttlSeconds * 1000,
        });
      } else {
        const existing = this.entries.get(item.key);
        if (!existing || existing.expiresAt <= now) {
          this.entries.delete(item.key);
          this.entries.set(item.key, {
            value: "1",
            expiresAt: now + item.ttlSeconds * 1000,
          });
        } else {
          const next = (parseInt(existing.value, 10) || 0) + 1;
          existing.value = String(next);
        }
      }
    }
    this.pruneIfNeeded(now);
  }

  public async del(key: string): Promise<void> {
    this.entries.delete(key);
  }

  public get size(): number {
    return this.entries.size;
  }

  private pruneIfNeeded(now: number): void {
    if (this.entries.size <= this.maxEntries) return;

    // Pass 1: remove expired entries.
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }

    // Pass 2: if still over capacity, evict oldest entries.
    if (this.entries.size > this.maxEntries) {
      const excess = this.entries.size - this.maxEntries;
      let removed = 0;
      for (const key of this.entries.keys()) {
        this.entries.delete(key);
        removed += 1;
        if (removed >= excess) break;
      }
    }
  }
}

export interface SmsRateLimiterOptions {
  /** Returns primary store (e.g. Redis) when ready, or null when unavailable. */
  getPrimary?: () => RateLimitStore | null;
  /** Fallback store used when primary is unavailable or throws. */
  fallback: RateLimitStore;
  /** Milliseconds to stay on fallback after a primary failure before retrying. */
  cooldownMs?: number;
  now?: () => number;
  /** Optional callback invoked when falling back to memory store. */
  onFallback?: (reason: "unavailable" | "error", error?: unknown) => void;
}

export class SmsRateLimiter {
  private readonly getPrimary?: () => RateLimitStore | null;
  private readonly fallback: RateLimitStore;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly onFallback?: (
    reason: "unavailable" | "error",
    error?: unknown,
  ) => void;
  private cooldownUntil = 0;

  constructor(options: SmsRateLimiterOptions) {
    this.getPrimary = options.getPrimary;
    this.fallback = options.fallback;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? (() => Date.now());
    this.onFallback = options.onFallback;
  }

  /** Reset circuit-breaker cooldown (e.g. when Redis emits ready). */
  public resetCooldown(): void {
    this.cooldownUntil = 0;
  }

  private async runWithFallback<T>(
    operation: (store: RateLimitStore) => Promise<T>,
  ): Promise<T> {
    if (this.now() < this.cooldownUntil) {
      return operation(this.fallback);
    }

    const primary = this.getPrimary?.() ?? null;
    if (!primary) {
      this.onFallback?.("unavailable");
      return operation(this.fallback);
    }

    try {
      return await operation(primary);
    } catch (error) {
      this.cooldownUntil = this.now() + this.cooldownMs;
      this.onFallback?.("error", error);
      return operation(this.fallback);
    }
  }

  /**
   * Progressive anti-abuse check before sending an SMS verification code.
   */
  public async checkSmsSendRateLimit(
    phone: string,
    ip: string,
  ): Promise<SmsSendRateLimitResult> {
    const keys = [
      `sms:send:phone:${phone}:60s`,
      `sms:send:phone:${phone}:24h`,
      `sms:send:ip:${ip}:1h`,
      `sms:send:phone:${phone}:10m`,
      `sms:send:ip:${ip}:1m`,
    ] as const;

    const [phone60sVal, phone24hVal, ip1hVal, phone10mVal, ip1mVal] =
      await this.runWithFallback((store) => store.getMany(keys));

    // 1. 60-second cooldown per phone number.
    if (phone60sVal !== null) {
      return {
        allowed: false,
        requireCaptcha: false,
        reason: "RATE_LIMITED_60S",
      };
    }

    // 2. 24-hour cap per phone number (max 15).
    const phone24hCount = parseInt(phone24hVal || "0", 10);
    if (phone24hCount >= 15) {
      return {
        allowed: false,
        requireCaptcha: false,
        reason: "RATE_LIMITED_24H",
      };
    }

    // 3. 1-hour cap per IP address (max 30).
    const ip1hCount = parseInt(ip1hVal || "0", 10);
    if (ip1hCount >= 30) {
      return {
        allowed: false,
        requireCaptcha: false,
        reason: "RATE_LIMITED_IP_1H",
      };
    }

    // 4. 10-minute phone threshold (>=3 requires captcha).
    const phone10mCount = parseInt(phone10mVal || "0", 10);
    if (phone10mCount >= 3) {
      return { allowed: true, requireCaptcha: true };
    }

    // 5. 1-minute IP threshold (>=5 requires captcha).
    const ip1mCount = parseInt(ip1mVal || "0", 10);
    if (ip1mCount >= 5) {
      return { allowed: true, requireCaptcha: true };
    }

    return { allowed: true, requireCaptcha: false };
  }

  /**
   * Record counters after an SMS verification code is successfully sent.
   */
  public async recordSmsSend(phone: string, ip: string): Promise<void> {
    const ops: RateLimitBatchOp[] = [
      {
        op: "setEx",
        key: `sms:send:phone:${phone}:60s`,
        value: "1",
        ttlSeconds: 60,
      },
      {
        op: "incrWithTtl",
        key: `sms:send:phone:${phone}:10m`,
        ttlSeconds: 600,
      },
      {
        op: "incrWithTtl",
        key: `sms:send:phone:${phone}:24h`,
        ttlSeconds: 86400,
      },
      {
        op: "incrWithTtl",
        key: `sms:send:ip:${ip}:1m`,
        ttlSeconds: 60,
      },
      {
        op: "incrWithTtl",
        key: `sms:send:ip:${ip}:1h`,
        ttlSeconds: 3600,
      },
    ];

    await this.runWithFallback((store) => store.applyBatch(ops));
  }

  /**
   * Check whether a phone number is allowed to attempt code verification.
   * Locked for 30 minutes (from first failure) after 5 failed attempts.
   */
  public async checkVerifyAttemptLimit(phone: string): Promise<boolean> {
    const raw = await this.runWithFallback((store) =>
      store.get(`sms:verify:fail:${phone}`),
    );
    const count = parseInt(raw || "0", 10);
    return count < 5;
  }

  /**
   * Increment verification failure counter with a 30-minute fixed window.
   */
  public async incrementVerifyFailCount(phone: string): Promise<void> {
    await this.runWithFallback((store) =>
      store.applyBatch([
        {
          op: "incrWithTtl",
          key: `sms:verify:fail:${phone}`,
          ttlSeconds: 1800,
        },
      ]),
    );
  }

  /**
   * Reset verification failure counter after successful verification.
   */
  public async resetVerifyFailCount(phone: string): Promise<void> {
    await this.runWithFallback((store) =>
      store.del(`sms:verify:fail:${phone}`),
    );
  }
}
