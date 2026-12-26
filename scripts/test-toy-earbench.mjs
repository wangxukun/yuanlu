import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  clearToyJwksCache,
  verifyBilibiliToyIdentityToken,
} from "../core/toy/bilibili-identity.ts";
import {
  formatClaimCode,
  normalizeClaimCode,
  reportCodePayloadSchema,
} from "../core/toy/dto.ts";
import { earbenchPackService } from "../core/toy/earbench-pack.service.ts";

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function testEs256IdentityVerification() {
  clearToyJwksCache();
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const pubJwk = publicKey.export({ format: "jwk" });
  pubJwk.kid = "test-kid-1";
  pubJwk.alg = "ES256";

  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(
    JSON.stringify({ alg: "ES256", kid: "test-kid-1", typ: "JWT" }),
  );
  const payload = toBase64Url(
    JSON.stringify({
      iss: "https://api.bilibili.com/x/toy",
      aud: "toy:earbench-999",
      sub: "open_user_abc123",
      exp: now + 600,
      jti: "jti-001",
    }),
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign("sha256", Buffer.from(signingInput, "utf8"), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  const token = `${signingInput}.${toBase64Url(sig)}`;

  const mockFetch = async () =>
    new Response(JSON.stringify({ keys: [pubJwk] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  const ok = await verifyBilibiliToyIdentityToken(token, {
    fetchFn: mockFetch,
    expectedToyId: "earbench-999",
    nowSec: () => now,
  });
  assert.ok(ok, "Valid ES256 token should pass verification");
  assert.equal(ok.toyOpenId, "open_user_abc123");
  assert.equal(ok.source, "jwks");

  // Wrong audience must fail.
  const badAud = await verifyBilibiliToyIdentityToken(token, {
    fetchFn: mockFetch,
    expectedToyId: "other-toy",
    nowSec: () => now,
  });
  assert.equal(badAud, null, "Wrong audience must be rejected");

  // Expired token must fail.
  const expired = await verifyBilibiliToyIdentityToken(token, {
    fetchFn: mockFetch,
    expectedToyId: "earbench-999",
    nowSec: () => now + 700,
  });
  assert.equal(expired, null, "Expired token must be rejected");

  console.log("PASS: testEs256IdentityVerification");
}

async function testPackSigningAndSanitization() {
  earbenchPackService.clearCache();

  const bad = await earbenchPackService.getSignedPack("../etc/passwd");
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "INVALID_PACK_ID");

  const mockPack = {
    id: "daily-2026-12-26",
    category: "daily",
    title: "每日靶向精听",
    subtitle: "5 句真实原声",
    cefrRange: "B1-B2",
    clipCount: 1,
    generatedAt: "2026-12-26T00:00:00Z",
    clips: [
      {
        id: "clip_1",
        episodeId: "ep_1",
        subtitleId: 3,
        episodeTitle: "Test Ep",
        podcastTitle: "BBC 6 Minute English",
        accent: "uk",
        cefr: "B1",
        tier: 3,
        wpm: 155,
        durationMs: 5200,
        audioKey: "audio/abc12345.mp3",
        nativePeaks: [10, 50, 80],
        enText: "Hello world",
        zhText: "你好世界",
        words: [["Hello", 0, 500]],
        liaisons: [],
        phonemeTags: ["r"],
        question: { kind: "blank_choice" },
      },
    ],
  };

  const res = await earbenchPackService.getSignedPack("daily-2026-12-26", {
    ossPrefix: "yuanlu/toy-earbench",
    readJson: async (key) =>
      key === "yuanlu/toy-earbench/packs/daily-2026-12-26.json"
        ? mockPack
        : null,
    signUrl: async (key, ttl) => `https://signed.example/${key}?ttl=${ttl}`,
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(
      res.pack.clips[0].audioUrl,
      "https://signed.example/yuanlu/toy-earbench/audio/abc12345.mp3?ttl=10800",
    );
  }
  console.log("PASS: testPackSigningAndSanitization");
}

function testDtoAndCodeHelpers() {
  assert.equal(normalizeClaimCode(" yl-7k3m "), "YL7K3M");
  assert.equal(formatClaimCode("YL7K3M"), "YL-7K3M");

  const parsed = reportCodePayloadSchema.safeParse({
    cefr: "B2",
    cefrLabel: "B2+ · 职场/新闻实战",
    maxWpm: 176,
    compositeScore: 81,
    titleBadge: "BBC 通勤准玩家",
    radar: { speed: 80, liaison: 74, ukAccent: 86, usAccent: 78, context: 84 },
    weakLiaisons: ["kind of", "want to"],
    recommendedEpisodeIds: ["ep_a", "ep_b"],
    savedClipIds: ["clip_1"],
  });
  assert.equal(parsed.success, true);
  console.log("PASS: testDtoAndCodeHelpers");
}

await testEs256IdentityVerification();
await testPackSigningAndSanitization();
testDtoAndCodeHelpers();
console.log("ALL TOY EARBENCH CORE TESTS PASSED");
