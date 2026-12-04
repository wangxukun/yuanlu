/**
 * Pure quiz builder and deterministic clip selectors for Bilibili Toy (toy-A).
 * Reuses corpus_clips word-level timestamps and fast-link acoustic detection.
 */

import { detectFastLinks, type TimedWord } from "../corpus/clip-core";

export type ToyMode = "rank" | "daily";
export type ToyCefrLevel = "A2" | "B1" | "B2" | "C1";

export interface ToyFastLink {
  startIdx: number;
  endIdx: number;
  durationSec: number;
  text: string;
}

export interface ToyBlankSpec {
  /** Zero-based index into words array */
  wordIndex: number;
  /** Exact clean word expected in this blank */
  answer: string;
  /** Original display token (may carry trailing punctuation) */
  displayToken: string;
  /** Leading punctuation if any */
  leadingPunct: string;
  /** Trailing punctuation if any */
  trailingPunct: string;
}

export interface ToyWordChip {
  id: string;
  text: string;
}

export interface ToyQuestion {
  clipid: string;
  episodeid: string;
  stageIndex: number;
  cefrLevel: ToyCefrLevel;
  wpm: number;
  duration: number;
  clipOffset: number;
  audioUrl: string;
  coverUrl: string | null;
  sourceLabel: string;
  enText: string;
  zhText: string;
  words: TimedWord[];
  blanks: ToyBlankSpec[];
  chips: ToyWordChip[];
  fastLinks: ToyFastLink[];
  phoneticTip: string;
  frequencyMhz: string;
}

export interface ToyPackResponse {
  packId: string;
  mode: ToyMode;
  date: string;
  source: "live" | "fallback";
  questions: ToyQuestion[];
}

export interface RawToyClipCandidate {
  clipid: string;
  episodeid: string;
  enText: string;
  zhText: string | null;
  wordsJson: unknown;
  wpm: number;
  duration: number;
  cefrLevel: string | null;
  coverUrl: string | null;
  sourceLabel: string | null;
  wordCount: number;
}

/** High-frequency English words excluded from blank selection so blanks stay meaningful */
const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "so",
  "of",
  "to",
  "in",
  "on",
  "at",
  "by",
  "for",
  "with",
  "from",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "it",
  "its",
  "he",
  "she",
  "we",
  "they",
  "you",
  "i",
  "me",
  "my",
  "his",
  "her",
  "our",
  "their",
  "this",
  "that",
  "these",
  "those",
  "there",
  "here",
  "not",
  "no",
  "yes",
  "do",
  "does",
  "did",
  "has",
  "have",
  "had",
]);

/** Curated distractor groups of phonetically or semantically confusable podcast words */
const CONFUSABLE_GROUPS: string[][] = [
  ["actually", "actively", "accurately", "naturally", "gradually"],
  ["through", "though", "thought", "thorough", "throw"],
  ["course", "cause", "source", "force", "pause"],
  ["whole", "hold", "role", "goal", "soul"],
  ["really", "rarely", "nearly", "clearly", "barely"],
  ["matter", "better", "letter", "latter", "later"],
  ["sense", "since", "scene", "seems", "signs"],
  ["point", "part", "past", "path", "plan"],
  ["world", "word", "work", "worth", "worse"],
  ["change", "chance", "charge", "choice", "check"],
  ["moment", "movement", "comment", "modern", "common"],
  ["different", "difficult", "distant", "distinct", "decent"],
  ["remember", "remind", "remain", "remove", "return"],
  ["understand", "underneath", "undertake", "overcome", "overlook"],
  ["something", "someone", "somehow", "somewhere", "sometimes"],
  ["around", "about", "across", "along", "among"],
  ["always", "almost", "already", "also", "although"],
  ["enough", "tough", "rough", "stuff", "still"],
  ["story", "study", "start", "state", "stage"],
  ["people", "purple", "paper", "proper", "popular"],
  ["believe", "relieve", "achieve", "receive", "behave"],
  ["create", "great", "grade", "grain", "grant"],
  ["listen", "lesson", "lessen", "loosen", "listened"],
  ["future", "feature", "figure", "failure", "further"],
  ["simple", "sample", "single", "signal", "similar"],
  ["reason", "season", "recent", "region", "result"],
  ["energy", "memory", "theory", "history", "mystery"],
  ["quiet", "quite", "quick", "quit", "quote"],
  ["effect", "affect", "effort", "offer", "often"],
  ["expect", "accept", "except", "aspect", "respect"],
];

/** Fallback general podcast vocabulary pool for distractors */
const GENERAL_DISTRACTORS = [
  "morning",
  "journey",
  "pattern",
  "curious",
  "balance",
  "context",
  "rhythm",
  "comfort",
  "honest",
  "sudden",
  "present",
  "control",
  "journey",
  "whisper",
  "silence",
  "capture",
  "meaning",
  "surface",
  "chapter",
  "process",
  "freedom",
  "culture",
  "routine",
  "insight",
  "weather",
  "network",
  "picture",
  "project",
  "feeling",
  "question",
];

/** Simple deterministic 32-bit FNV-1a hash */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 deterministic PRNG */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle */
function shuffleDeterministic<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = createRng(hashString(seedStr));
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Normalizes raw CEFR difficulty string into one of A2/B1/B2/C1 */
export function normalizeCefrLevel(
  raw: string | null | undefined,
): ToyCefrLevel {
  const upper = (raw ?? "").toUpperCase();
  if (upper.includes("A1") || upper.includes("A2") || upper.includes("EASY")) {
    return "A2";
  }
  if (upper.includes("C1") || upper.includes("C2") || upper.includes("HARD")) {
    return "C1";
  }
  if (upper.includes("B2")) {
    return "B2";
  }
  return "B1";
}

/** Splits a display token into leading punctuation, clean word, and trailing punctuation */
export function splitTokenPunctuation(token: string): {
  leadingPunct: string;
  cleanWord: string;
  trailingPunct: string;
} {
  const match = token.match(
    /^([^A-Za-z0-9']*)([A-Za-z0-9']+)([^A-Za-z0-9']*)$/,
  );
  if (!match) {
    return { leadingPunct: "", cleanWord: token, trailingPunct: "" };
  }
  return {
    leadingPunct: match[1] ?? "",
    cleanWord: match[2] ?? token,
    trailingPunct: match[3] ?? "",
  };
}

/** Safely parses wordsJson into TimedWord[] */
export function parseTimedWords(
  wordsJson: unknown,
  enText: string,
  duration: number,
): TimedWord[] {
  if (Array.isArray(wordsJson) && wordsJson.length > 0) {
    const valid: TimedWord[] = [];
    for (const item of wordsJson) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as TimedWord).word === "string" &&
        typeof (item as TimedWord).start === "number" &&
        typeof (item as TimedWord).end === "number"
      ) {
        valid.push({
          word: (item as TimedWord).word,
          start: (item as TimedWord).start,
          end: (item as TimedWord).end,
        });
      }
    }
    if (valid.length > 0) return valid;
  }

  // Fallback synthetic word timings evenly spread across clip duration
  const tokens = enText.trim().split(/\s+/).filter(Boolean);
  const safeDur = Math.max(duration, 2);
  const step = safeDur / Math.max(tokens.length, 1);
  return tokens.map((word, idx) => ({
    word,
    start: Number((idx * step).toFixed(2)),
    end: Number(((idx + 1) * step).toFixed(2)),
  }));
}

/** Builds a concise Chinese phonetic / connected-speech tip */
export function buildPhoneticTip(
  fastLinks: ToyFastLink[],
  words: TimedWord[],
  wpm: number,
): string {
  const first = fastLinks[0];
  if (first) {
    const nextWord = words[first.endIdx + 1]?.word;
    const phrase = nextWord ? `${first.text} ${nextWord}` : first.text;
    const ms = Math.round(first.durationSec * 1000);
    return ms > 0
      ? `连读透视：「${phrase}」中 "${first.text}" 仅占 ${ms}ms，母语者极速弱读粘连。`
      : `连读透视：注意 "${first.text}" 处的自然弱读连读。`;
  }
  if (wpm >= 175) {
    return `高语速挑战：本句语速达 ${wpm} WPM，捕捉重读实词即可锁住句意。`;
  }
  return `原声节奏：语速 ${wpm || 135} WPM，可切换 0.8x 慢放细听元音连缀。`;
}

/** Generates plausible distractor words for a set of answer words */
function pickDistractors(
  answers: string[],
  sentenceWordsLower: Set<string>,
  needed: number,
  seedStr: string,
): string[] {
  const picked: string[] = [];
  const used = new Set<string>([
    ...answers.map((a) => a.toLowerCase()),
    ...sentenceWordsLower,
  ]);

  // 1. Prefer curated confusable words matching any answer
  for (const ans of answers) {
    const lower = ans.toLowerCase();
    for (const group of CONFUSABLE_GROUPS) {
      if (group.includes(lower)) {
        for (const candidate of shuffleDeterministic(
          group,
          `${seedStr}:${lower}`,
        )) {
          if (!used.has(candidate) && picked.length < needed) {
            used.add(candidate);
            picked.push(candidate);
          }
        }
      }
    }
  }

  // 2. Same initial letter or similar length from general pool
  const firstAnswer = (answers[0] ?? "").toLowerCase();
  const scoredPool = GENERAL_DISTRACTORS.filter((w) => !used.has(w)).sort(
    (a, b) => {
      const scoreA =
        (a[0] === firstAnswer[0] ? 2 : 0) +
        (Math.abs(a.length - firstAnswer.length) <= 2 ? 1 : 0);
      const scoreB =
        (b[0] === firstAnswer[0] ? 2 : 0) +
        (Math.abs(b.length - firstAnswer.length) <= 2 ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return hashString(`${seedStr}:${a}`) - hashString(`${seedStr}:${b}`);
    },
  );

  for (const w of scoredPool) {
    if (picked.length >= needed) break;
    if (!used.has(w)) {
      used.add(w);
      picked.push(w);
    }
  }

  return picked;
}

/**
 * Transforms a raw corpus clip into a playable ToyQuestion with blanks, chips, and tips.
 */
export function buildToyQuestionFromClip(params: {
  clip: RawToyClipCandidate;
  stageIndex: number;
  audioUrl: string;
  duration: number;
  clipOffset: number;
  coverUrl: string | null;
  seed: string;
}): ToyQuestion {
  const { clip, stageIndex, audioUrl, duration, clipOffset, coverUrl, seed } =
    params;
  const cefrLevel = normalizeCefrLevel(clip.cefrLevel);
  const words = parseTimedWords(clip.wordsJson, clip.enText, duration);
  const fastLinks = detectFastLinks(words);

  // Score each word as a candidate blank
  const fastLinkNeighborIdx = new Set<number>();
  for (const link of fastLinks) {
    fastLinkNeighborIdx.add(link.endIdx + 1);
    fastLinkNeighborIdx.add(link.startIdx);
  }

  const candidateIndices: Array<{
    idx: number;
    score: number;
    cleanWord: string;
  }> = [];
  const sentenceWordsLower = new Set<string>();

  words.forEach((w, idx) => {
    const { cleanWord } = splitTokenPunctuation(w.word ?? "");
    const lower = cleanWord.toLowerCase();
    if (lower) sentenceWordsLower.add(lower);
    if (!/^[A-Za-z][A-Za-z']{2,14}$/.test(cleanWord)) return;
    if (STOP_WORDS.has(lower)) return;
    // Avoid capitalized proper nouns in the middle of the sentence
    if (idx > 0 && /^[A-Z]/.test(cleanWord)) return;

    let score = cleanWord.length >= 5 && cleanWord.length <= 10 ? 3 : 1;
    if (fastLinkNeighborIdx.has(idx)) score += 3;
    // Prefer middle portion of sentence for better listening rhythm
    if (idx >= 1 && idx <= words.length - 2) score += 1;
    candidateIndices.push({ idx, score, cleanWord });
  });

  // Fallback if all words were filtered out
  if (candidateIndices.length === 0) {
    words.forEach((w, idx) => {
      const { cleanWord } = splitTokenPunctuation(w.word ?? "");
      if (cleanWord.length >= 2) {
        candidateIndices.push({ idx, score: 1, cleanWord });
      }
    });
  }

  candidateIndices.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (
      hashString(`${seed}:${clip.clipid}:${a.idx}`) -
      hashString(`${seed}:${clip.clipid}:${b.idx}`)
    );
  });

  // A2/B1 -> 1 blank, B2/C1 -> 2 blanks (when enough spaced candidates exist)
  const desiredBlanks = cefrLevel === "B2" || cefrLevel === "C1" ? 2 : 1;
  const chosenIndices: number[] = [];
  const chosenLower = new Set<string>();

  for (const cand of candidateIndices) {
    if (chosenIndices.length >= desiredBlanks) break;
    const lower = cand.cleanWord.toLowerCase();
    if (chosenLower.has(lower)) continue;
    // Keep blanks at least 2 tokens apart for readability
    if (chosenIndices.some((existing) => Math.abs(existing - cand.idx) < 2))
      continue;
    chosenIndices.push(cand.idx);
    chosenLower.add(lower);
  }

  if (chosenIndices.length === 0 && words.length > 0) {
    chosenIndices.push(Math.floor(words.length / 2));
  }
  chosenIndices.sort((a, b) => a - b);

  const blanks: ToyBlankSpec[] = chosenIndices.map((wordIndex) => {
    const token = words[wordIndex]?.word ?? "";
    const { leadingPunct, cleanWord, trailingPunct } =
      splitTokenPunctuation(token);
    return {
      wordIndex,
      answer: cleanWord,
      displayToken: token,
      leadingPunct,
      trailingPunct,
    };
  });

  const targetChipCount = blanks.length >= 2 ? 6 : 4;
  const distractors = pickDistractors(
    blanks.map((b) => b.answer),
    sentenceWordsLower,
    Math.max(targetChipCount - blanks.length, 2),
    `${seed}:${clip.clipid}`,
  );

  // Match casing of first blank if it was lowercase
  const chipTexts = shuffleDeterministic(
    [...blanks.map((b) => b.answer.toLowerCase()), ...distractors],
    `${seed}:chips:${clip.clipid}`,
  );

  const chips: ToyWordChip[] = chipTexts.map((text, idx) => ({
    id: `${clip.clipid}-c${idx}`,
    text,
  }));

  const freqBase =
    88.5 + stageIndex * 2.4 + (hashString(clip.clipid) % 9) * 0.1;
  const frequencyMhz = `${freqBase.toFixed(1)} MHz`;

  return {
    clipid: clip.clipid,
    episodeid: clip.episodeid,
    stageIndex,
    cefrLevel,
    wpm: clip.wpm || 135,
    duration,
    clipOffset,
    audioUrl,
    coverUrl,
    sourceLabel: clip.sourceLabel?.trim() || "远路播客精选原声",
    enText: clip.enText,
    zhText: clip.zhText?.trim() || "点击收听原声语境，捕捉地道表达。",
    words,
    blanks,
    chips,
    fastLinks,
    phoneticTip: buildPhoneticTip(fastLinks, words, clip.wpm || 135),
    frequencyMhz,
  };
}

/**
 * Deterministically selects `count` clips for the daily radio challenge across distinct episodes.
 */
export function selectDailySeededClips<
  T extends Pick<RawToyClipCandidate, "clipid" | "episodeid">,
>(candidates: T[], chinaDateStr: string, count = 5): T[] {
  const ranked = [...candidates].sort(
    (a, b) =>
      hashString(`daily:${chinaDateStr}:${a.clipid}`) -
      hashString(`daily:${chinaDateStr}:${b.clipid}`),
  );
  const picked: T[] = [];
  const usedEpisodes = new Set<string>();

  for (const item of ranked) {
    if (picked.length >= count) break;
    if (usedEpisodes.has(item.episodeid)) continue;
    usedEpisodes.add(item.episodeid);
    picked.push(item);
  }
  // Backfill if distinct episodes were fewer than count
  if (picked.length < count) {
    const pickedIds = new Set(picked.map((p) => p.clipid));
    for (const item of ranked) {
      if (picked.length >= count) break;
      if (!pickedIds.has(item.clipid)) {
        pickedIds.add(item.clipid);
        picked.push(item);
      }
    }
  }
  return picked;
}

/**
 * Selects an 8-stage ladder (A2 x2 -> B1 x2 -> B2 x2 -> C1 x2) with graceful tier fallback.
 */
export function selectRankedLadderClips<
  T extends Pick<RawToyClipCandidate, "clipid" | "episodeid" | "cefrLevel">,
>(candidates: T[], seedStr: string): T[] {
  const tiers: ToyCefrLevel[] = ["A2", "B1", "B2", "C1"];
  const byTier: Record<ToyCefrLevel, T[]> = { A2: [], B1: [], B2: [], C1: [] };

  for (const item of candidates) {
    byTier[normalizeCefrLevel(item.cefrLevel)].push(item);
  }

  for (const tier of tiers) {
    byTier[tier] = shuffleDeterministic(
      byTier[tier],
      `rank:${seedStr}:${tier}`,
    );
  }

  const picked: T[] = [];
  const usedClipIds = new Set<string>();
  const usedEpisodes = new Set<string>();

  const takeFromPool = (pool: T[], allowRepeatEpisode: boolean): T | null => {
    for (const item of pool) {
      if (usedClipIds.has(item.clipid)) continue;
      if (!allowRepeatEpisode && usedEpisodes.has(item.episodeid)) continue;
      usedClipIds.add(item.clipid);
      usedEpisodes.add(item.episodeid);
      return item;
    }
    return null;
  };

  const targetSlots: ToyCefrLevel[] = [
    "A2",
    "A2",
    "B1",
    "B1",
    "B2",
    "B2",
    "C1",
    "C1",
  ];
  const allShuffled = shuffleDeterministic(candidates, `rank:${seedStr}:all`);

  for (const tier of targetSlots) {
    const chosen =
      takeFromPool(byTier[tier], false) ??
      takeFromPool(allShuffled, false) ??
      takeFromPool(byTier[tier], true) ??
      takeFromPool(allShuffled, true);
    if (chosen) picked.push(chosen);
  }

  return picked;
}
