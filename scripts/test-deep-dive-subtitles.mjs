import assert from "node:assert/strict";
import { createDeepDiveSubtitleMatcher } from "../core/episode/deep-dive-subtitles.ts";

const subtitles = [
  {
    id: 0,
    start: 1,
    end: 4,
    textEn: "Well, I don’t like winter.",
    textCn: "嗯，我不喜欢冬天。",
    words: [
      { word: "Well", start: 1, end: 1.4 },
      { word: "I", start: 1.5, end: 1.6 },
      { word: "don't", start: 1.6, end: 2.0 },
      { word: "like", start: 2, end: 2.5 },
      { word: "winter", start: 2.5, end: 3.2 },
    ],
  },
  {
    id: 1,
    start: 4.2,
    end: 6.5,
    textEn: "But I’m trying",
    textCn: "但我正在努力",
  },
  {
    id: 2,
    start: 6.5,
    end: 8,
    textEn: "to like it more.",
    textCn: "更喜欢它。",
  },
  { id: 3, start: 10, end: 12, textEn: "I like it now, at least.", textCn: "" },
];
const match = createDeepDiveSubtitleMatcher(subtitles);

assert.deepEqual(match("Well, I don't like winter."), {
  source: { subtitleId: 0, startTime: 1, endTime: 4 },
  translation: "嗯，我不喜欢冬天。",
});
assert.deepEqual(match("But I'm trying to like it more."), {
  source: { subtitleId: null, startTime: 4.2, endTime: 8 },
  translation: "但我正在努力 更喜欢它。",
});
assert.deepEqual(match("I don't like"), {
  source: { subtitleId: null, startTime: 1.5, endTime: 2.5 },
  translation: undefined,
});
assert.deepEqual(match("like it now"), {
  source: { subtitleId: null, startTime: 10, endTime: 12 },
  translation: undefined,
});
assert.equal(match("I don’t like summer."), null);
assert.equal(match("winter to like"), null);
assert.equal(match("…"), null);

const matchRepeated = createDeepDiveSubtitleMatcher([
  ...subtitles,
  { id: 4, start: 13, end: 14, textEn: "I don't like.", textCn: "我不喜欢。" },
]);
assert.equal(matchRepeated("I don't like").source.subtitleId, 4);

console.log("Deep-dive subtitle alignment checks passed");
