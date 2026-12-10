/**
 * scripts/test-sms-rate-limiter.mjs — Unit tests for SMS rate limiter & Redis fallback.
 *
 * Tests core/auth/rate-limiter.core.ts directly via Node >=22 type stripping.
 * Run: node scripts/test-sms-rate-limiter.mjs
 */
import {
  MemoryRateLimitStore,
  SmsRateLimiter,
} from "../core/auth/rate-limiter.core.ts";

let failed = 0;
function assert(cond, msg) {
  if (cond) {
    console.log("PASS:", msg);
  } else {
    console.error("FAIL:", msg);
    failed++;
  }
}

async function run() {
  let currentTime = 1_700_000_000_000;
  const now = () => currentTime;
  const advanceSec = (sec) => {
    currentTime += sec * 1000;
  };

  console.log(
    "=== 1. Progressive send rate limits in MemoryRateLimitStore ===",
  );
  {
    const mem = new MemoryRateLimitStore({ now });
    const limiter = new SmsRateLimiter({
      getPrimary: () => null,
      fallback: mem,
      now,
    });

    const r0 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.4");
    assert(
      r0.allowed && !r0.requireCaptcha,
      "Initial send is allowed without captcha",
    );

    await limiter.recordSmsSend("13800138000", "1.2.3.4");
    const r1 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.4");
    assert(
      !r1.allowed && r1.reason === "RATE_LIMITED_60S",
      "Blocked within 60s cooldown",
    );

    // Advance 61s -> cooldown expires, 10m count is 1 (< 3)
    advanceSec(61);
    const r2 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.4");
    assert(r2.allowed && !r2.requireCaptcha, "Allowed after 60s cooldown");

    // 2nd and 3rd sends -> 10m count becomes 3 -> requires captcha
    await limiter.recordSmsSend("13800138000", "1.2.3.4");
    advanceSec(61);
    await limiter.recordSmsSend("13800138000", "1.2.3.4");
    advanceSec(61);
    const r3 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.4");
    assert(
      r3.allowed && r3.requireCaptcha,
      "Requires captcha after 3 sends in 10 minutes",
    );

    // Advance past 10m from first send (already advanced 183s, advance 420s -> 603s total)
    advanceSec(420);
    const r4 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.4");
    assert(
      r4.allowed && !r4.requireCaptcha,
      "10m fixed window expires from first send (not reset on subsequent sends)",
    );

    // Reach 15 sends within 24h -> RATE_LIMITED_24H
    for (let i = 0; i < 12; i++) {
      await limiter.recordSmsSend("13800138000", `1.2.3.${10 + i}`);
      advanceSec(61);
    }
    const r15 = await limiter.checkSmsSendRateLimit("13800138000", "1.2.3.99");
    assert(
      !r15.allowed && r15.reason === "RATE_LIMITED_24H",
      "Blocked after 15 sends in 24h",
    );
  }

  console.log("=== 2. IP-level rate limits (1m captcha & 1h cap) ===");
  {
    const mem = new MemoryRateLimitStore({ now });
    const limiter = new SmsRateLimiter({
      getPrimary: () => null,
      fallback: mem,
      now,
    });

    for (let i = 0; i < 5; i++) {
      await limiter.recordSmsSend(`1390000000${i}`, "9.9.9.9");
    }
    const rIp1m = await limiter.checkSmsSendRateLimit("13999999999", "9.9.9.9");
    assert(
      rIp1m.allowed && rIp1m.requireCaptcha,
      "Requires captcha after 5 sends from same IP in 1m",
    );

    advanceSec(61);
    for (let i = 0; i < 25; i++) {
      await limiter.recordSmsSend(
        `137000000${String(i).padStart(2, "0")}`,
        "9.9.9.9",
      );
    }
    const rIp1h = await limiter.checkSmsSendRateLimit("13699999999", "9.9.9.9");
    assert(
      !rIp1h.allowed && rIp1h.reason === "RATE_LIMITED_IP_1H",
      "Blocked after 30 sends from same IP in 1h",
    );
  }

  console.log("=== 3. Verify brute-force lockout & reset ===");
  {
    const mem = new MemoryRateLimitStore({ now });
    const limiter = new SmsRateLimiter({
      getPrimary: () => null,
      fallback: mem,
      now,
    });

    const phone = "13769516580";
    for (let i = 0; i < 4; i++) {
      await limiter.incrementVerifyFailCount(phone);
      advanceSec(60);
    }
    assert(
      await limiter.checkVerifyAttemptLimit(phone),
      "Allowed when fail count is 4 (< 5)",
    );

    await limiter.incrementVerifyFailCount(phone);
    assert(
      !(await limiter.checkVerifyAttemptLimit(phone)),
      "Locked when fail count reaches 5",
    );

    // 30m window started at first failure (4*60=240s already passed); advance 1561s -> 1801s
    advanceSec(1561);
    assert(
      await limiter.checkVerifyAttemptLimit(phone),
      "Unlocked after 30m fixed window from first failure",
    );

    for (let i = 0; i < 5; i++) {
      await limiter.incrementVerifyFailCount(phone);
    }
    assert(
      !(await limiter.checkVerifyAttemptLimit(phone)),
      "Locked again at 5 failures",
    );
    await limiter.resetVerifyFailCount(phone);
    assert(
      await limiter.checkVerifyAttemptLimit(phone),
      "Unlocked immediately after resetVerifyFailCount",
    );
  }

  console.log("=== 4. Redis failure fallback, cooldown, and auto-recovery ===");
  {
    const fallbackStore = new MemoryRateLimitStore({ now });
    const primaryBacking = new MemoryRateLimitStore({ now });
    let primaryHealthy = false;
    let primaryCalls = 0;
    const fallbackEvents = [];

    const flakyPrimary = {
      async getMany(keys) {
        primaryCalls++;
        if (!primaryHealthy) {
          throw new Error(
            'Reached the max retries per request limit (which is 3). Refer to "maxRetriesPerRequest" option for details.',
          );
        }
        return primaryBacking.getMany(keys);
      },
      async get(key) {
        primaryCalls++;
        if (!primaryHealthy) {
          throw new Error("Connection is closed.");
        }
        return primaryBacking.get(key);
      },
      async applyBatch(ops) {
        primaryCalls++;
        if (!primaryHealthy) {
          throw new Error("Command timed out");
        }
        return primaryBacking.applyBatch(ops);
      },
      async del(key) {
        primaryCalls++;
        if (!primaryHealthy) {
          throw new Error("Connection is closed.");
        }
        return primaryBacking.del(key);
      },
    };

    const limiter = new SmsRateLimiter({
      getPrimary: () => flakyPrimary,
      fallback: fallbackStore,
      cooldownMs: 30_000,
      now,
      onFallback: (reason) => fallbackEvents.push(reason),
    });

    // Primary throws MaxRetriesPerRequestError -> transparently falls back to memory
    const check1 = await limiter.checkSmsSendRateLimit(
      "13769516580",
      "10.0.0.1",
    );
    assert(
      check1.allowed &&
        fallbackEvents.length === 1 &&
        fallbackEvents[0] === "error",
      "Falls back to memory without throwing when Redis throws MaxRetriesPerRequestError",
    );

    // Subsequent call during 30s cooldown skips primary completely
    const callsBeforeCooldownOp = primaryCalls;
    await limiter.recordSmsSend("13769516580", "10.0.0.1");
    const check2 = await limiter.checkSmsSendRateLimit(
      "13769516580",
      "10.0.0.1",
    );
    assert(
      primaryCalls === callsBeforeCooldownOp &&
        !check2.allowed &&
        check2.reason === "RATE_LIMITED_60S",
      "Uses fallback directly during cooldown and enforces 60s limit consistently",
    );

    // Primary recovers + ready resets cooldown -> switches back to primary
    primaryHealthy = true;
    limiter.resetCooldown();
    const callsBeforeRecovery = primaryCalls;
    const check3 = await limiter.checkSmsSendRateLimit(
      "13769516580",
      "10.0.0.1",
    );
    assert(
      primaryCalls === callsBeforeRecovery + 1 && check3.allowed,
      "Resumes using primary store immediately after resetCooldown()",
    );
  }

  console.log("=== 5. Bounded memory eviction ===");
  {
    const mem = new MemoryRateLimitStore({ now, maxEntries: 3 });
    await mem.applyBatch([
      { op: "setEx", key: "k1", value: "1", ttlSeconds: 10 },
      { op: "setEx", key: "k2", value: "2", ttlSeconds: 60 },
      { op: "setEx", key: "k3", value: "3", ttlSeconds: 60 },
    ]);
    advanceSec(15); // k1 expires
    await mem.applyBatch([
      { op: "setEx", key: "k4", value: "4", ttlSeconds: 60 },
    ]);
    assert(
      mem.size === 3 &&
        (await mem.get("k1")) === null &&
        (await mem.get("k2")) === "2" &&
        (await mem.get("k4")) === "4",
      "Prunes expired entries before evicting active entries",
    );

    await mem.applyBatch([
      { op: "setEx", key: "k5", value: "5", ttlSeconds: 60 },
    ]);
    assert(
      mem.size === 3 &&
        (await mem.get("k2")) === null &&
        (await mem.get("k5")) === "5",
      "Evicts oldest entry when active entries exceed maxEntries",
    );
  }

  if (failed > 0) {
    console.error(`\n${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log("\nAll assertions passed!");
}

run().catch((err) => {
  console.error("Unhandled test error:", err);
  process.exit(1);
});
