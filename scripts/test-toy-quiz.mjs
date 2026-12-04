import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const ROOT = new URL("../", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    const s = specifier.startsWith("@/")
      ? ROOT + specifier.slice(2)
      : specifier;
    if (
      (s.startsWith(".") || s.startsWith("file:")) &&
      !/\.(ts|js|mjs|json)$/.test(s)
    ) {
      try {
        return nextResolve(s + ".ts", context);
      } catch {
        /* default resolution */
      }
    }
    return nextResolve(s, context);
  },
});

const { isAllowedToyOrigin, buildToyCorsHeaders } = await import(
  "../core/toy/toy-cors.ts"
);
const {
  buildToyQuestionFromClip,
  selectDailySeededClips,
  selectRankedLadderClips,
  normalizeCefrLevel,
} = await import("../core/toy/toy-quiz.core.ts");

// 1. CORS whitelist checks
assert.equal(isAllowedToyOrigin("https://www.bilibili.com"), true);
assert.equal(isAllowedToyOrigin("https://m.bilibili.com"), true);
assert.equal(isAllowedToyOrigin("http://localhost:5173"), true);
assert.equal(isAllowedToyOrigin("http://127.0.0.1:4173"), true);
assert.equal(isAllowedToyOrigin("https://evil.example.com"), false);
assert.equal(isAllowedToyOrigin("https://www.bilibili.com.evil.com"), false);
assert.equal(isAllowedToyOrigin(null), false);

const allowedHeaders = buildToyCorsHeaders("https://www.bilibili.com");
assert.equal(
  allowedHeaders["Access-Control-Allow-Origin"],
  "https://www.bilibili.com",
);
assert.equal(allowedHeaders["Vary"], "Origin");

const blockedHeaders = buildToyCorsHeaders("https://evil.example.com");
assert.equal(blockedHeaders["Access-Control-Allow-Origin"], undefined);
assert.equal(blockedHeaders["Vary"], "Origin");

// 2. Question builder checks
const sampleClip = {
  clipid: "clip_test_01",
  episodeid: "ep_test_01",
  enText: "I really want to understand how people remember stories.",
  zhText: "我真的很想理解人们是如何记住故事的。",
  wordsJson: [
    { word: "I", start: 0.0, end: 0.1 },
    { word: "really", start: 0.12, end: 0.42 },
    { word: "want", start: 0.43, end: 0.52 },
    { word: "to", start: 0.52, end: 0.58 },
    { word: "understand", start: 0.59, end: 1.15 },
    { word: "how", start: 1.18, end: 1.32 },
    { word: "people", start: 1.35, end: 1.72 },
    { word: "remember", start: 1.75, end: 2.25 },
    { word: "stories.", start: 2.28, end: 2.85 },
  ],
  wpm: 168,
  duration: 3.2,
  cefrLevel: "B2",
  coverUrl: null,
  sourceLabel: "All Ears English",
  wordCount: 9,
};

const q = buildToyQuestionFromClip({
  clip: sampleClip,
  stageIndex: 2,
  audioUrl: "https://wxkzd.oss-cn-beijing.aliyuncs.com/yuanlu/clips/test.aac",
  duration: 3.2,
  clipOffset: 0.25,
  coverUrl: null,
  seed: "test-seed",
});

assert.equal(q.cefrLevel, "B2");
assert.equal(q.blanks.length, 2, "B2 clip should produce 2 blanks");
assert.ok(q.chips.length >= 4, "Should produce at least 4 chips");
// Every blank answer must appear in chips
const chipSet = new Set(q.chips.map((c) => c.text.toLowerCase()));
for (const b of q.blanks) {
  assert.ok(
    chipSet.has(b.answer.toLowerCase()),
    `Chip set missing answer "${b.answer}"`,
  );
}
// Chips must be unique
assert.equal(chipSet.size, q.chips.length, "Chips should have unique texts");
assert.ok(q.phoneticTip.length > 0, "Should produce a phonetic tip");

// 3. Daily deterministic selection checks
const mockPool = Array.from({ length: 20 }, (_, i) => ({
  clipid: `clip_${i}`,
  episodeid: `ep_${i % 10}`,
  cefrLevel: ["A2", "B1", "B2", "C1"][i % 4],
}));

const dailyA = selectDailySeededClips(mockPool, "2026-12-04", 5);
const dailyB = selectDailySeededClips(mockPool, "2026-12-04", 5);
const dailyNext = selectDailySeededClips(mockPool, "2026-12-05", 5);

assert.equal(dailyA.length, 5);
assert.deepEqual(
  dailyA.map((x) => x.clipid),
  dailyB.map((x) => x.clipid),
  "Daily selection must be deterministic for the same date",
);
assert.equal(
  new Set(dailyA.map((x) => x.episodeid)).size,
  5,
  "Daily selection should pick 5 distinct episodes when available",
);
assert.notDeepEqual(
  dailyA.map((x) => x.clipid),
  dailyNext.map((x) => x.clipid),
  "Different dates should select different sets",
);

// 4. Ranked ladder selection checks
const ladder = selectRankedLadderClips(mockPool, "rank-seed-1");
assert.equal(ladder.length, 8);
assert.deepEqual(
  ladder.map((x) => normalizeCefrLevel(x.cefrLevel)),
  ["A2", "A2", "B1", "B1", "B2", "B2", "C1", "C1"],
);

console.log("[test-toy-quiz] ALL PASSED");
