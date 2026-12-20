"use client";

import { useEffect, useState } from "react";
import { Bookmark, Headphones, Loader2, Pause, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { toggleSentenceSave } from "@/lib/actions/sentences-actions";
import { handleDictionaryQuotaBlock } from "@/lib/client/dictionary-quota";
import { handleVocabularyQuotaBlock } from "@/lib/client/vocabulary-quota";
import type { DictEntryDTO } from "@/core/dictionary/dto";
import type { DeepDiveSentenceSource } from "@/core/episode/deep-dive-subtitles";
import type { DeepDiveContent } from "@/core/episode/episode-deep-dive.service";
import { VocabularyModal } from "./transcript/VocabularyModal";
import { pronunciationUrl, useDeepDiveAudio } from "./useDeepDiveAudio";

interface VocabularyContext {
  word: string;
  contextSentence?: string;
  translation?: string;
  timestamp?: number;
}

const actionClass =
  "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-primary-700 transition-colors hover:bg-primary-100 focus-visible:outline-primary-500 disabled:cursor-default disabled:hover:bg-transparent dark:text-primary-300 dark:hover:bg-primary-900/50 dark:disabled:hover:bg-transparent";
const sectionTitleClass =
  "mb-4 text-xs font-bold uppercase tracking-widest text-ink-500 dark:text-ink-400";
const wordKey = (word: string) =>
  word.trim().toLowerCase().replace(/[’‘]/g, "'");
const rangeKey = (start: number, end: number, text: string) =>
  JSON.stringify([start, end, text]);
const sentenceKey = (source: DeepDiveSentenceSource, text: string) =>
  source.subtitleId == null
    ? rangeKey(source.startTime, source.endTime, text)
    : `cue-${source.subtitleId}`;

export default function EpisodeDeepDiveStudy({
  episodeid,
  episodeTitle,
  audioUrl,
  content,
  activeFilter,
}: {
  episodeid: string;
  episodeTitle?: string;
  audioUrl?: string;
  content: DeepDiveContent;
  activeFilter: keyof DeepDiveContent | "all";
}) {
  const [savedWords, setSavedWords] = useState(new Set<string>());
  const [savedSentences, setSavedSentences] = useState<Set<string> | null>(
    null,
  );
  const [savingWord, setSavingWord] = useState<string | null>(null);
  const [savingSentence, setSavingSentence] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{
    context: VocabularyContext;
    requireDefinition: boolean;
  } | null>(null);
  const [dictData, setDictData] = useState<DictEntryDTO | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const audio = useDeepDiveAudio(episodeid, audioUrl);
  const stopAudio = audio.stop;
  const canSaveLookup =
    !lookup?.requireDefinition ||
    Boolean(dictData?.definitions?.some((part) => part.meaning_cn?.trim()));

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch("/api/vocabulary/words", { signal })
      .then((res) => res.json())
      .then((body) => {
        if (!signal.aborted && body.success && Array.isArray(body.data)) {
          setSavedWords(
            (previous) => new Set([...previous, ...body.data.map(wordKey)]),
          );
        }
      })
      .catch(() => {});
    fetch(`/api/sentences/keys?episodeid=${encodeURIComponent(episodeid)}`, {
      signal,
    })
      .then((res) => res.json())
      .then((body) => {
        if (!body.success) throw new Error("Could not load sentence bookmarks");
        if (signal.aborted) return;
        const keys = new Set<string>(
          body.data.subtitleIds.map((id: number) => `cue-${id}`),
        );
        for (const item of body.data.ranges ?? []) {
          keys.add(rangeKey(item.startTime, item.endTime, item.enText));
        }
        setSavedSentences(keys);
      })
      .catch(() => {
        if (!signal.aborted) setSavedSentences(new Set());
      });
    return () => controller.abort();
  }, [episodeid]);

  useEffect(() => {
    stopAudio();
  }, [activeFilter, stopAudio]);

  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const { signal } = controller;
    fetch(`/api/dict/${encodeURIComponent(wordKey(lookup.context.word))}`, {
      signal,
    })
      .then((res) => res.json())
      .then((body) => {
        if (signal.aborted || handleDictionaryQuotaBlock(body)) return;
        if (body.success && body.data) setDictData(body.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!signal.aborted) setIsLookingUp(false);
      });
    return () => controller.abort();
  }, [lookup]);

  function openLookup(context: VocabularyContext, requireDefinition = false) {
    stopAudio();
    setDictData(null);
    setIsLookingUp(true);
    setLookup({ context, requireDefinition });
  }

  async function saveLookup() {
    if (!lookup || isLookingUp || !canSaveLookup) return;
    const { context } = lookup;
    const word = wordKey(context.word);
    if (savingWord || savedWords.has(word)) return;
    setSavingWord(word);
    try {
      const res = await fetch("/api/vocabulary/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...context,
          episodeid,
          word,
          definition: dictData?.definitions
            ?.map((part) => `[${part.pos}] ${part.meaning_cn}`)
            .join("；"),
          speakUrl: dictData?.audio_urls?.us || pronunciationUrl(word, "US"),
        }),
      });
      const body = await res.json();
      if (
        body.success ||
        (body.data?.word && wordKey(body.data.word) === word)
      ) {
        setSavedWords((previous) => new Set(previous).add(word));
        setLookup((current) => (current === lookup ? null : current));
        toast.success(body.success ? "已加入生词本" : "已在生词本中");
      } else if (!handleVocabularyQuotaBlock(body)) {
        toast.error(body.message || "生词收藏失败，请重试");
      }
    } catch {
      toast.error("生词收藏失败，请重试");
    } finally {
      setSavingWord(null);
    }
  }

  async function saveSentence(quote: DeepDiveContent["shadowing"][number]) {
    if (!quote.source || !savedSentences || savingSentence) return;
    const key = sentenceKey(quote.source, quote.text);
    setSavingSentence(key);
    try {
      const result = await toggleSentenceSave({
        episodeid,
        ...quote.source,
        matchByRange: quote.source.subtitleId == null,
        enText: quote.text,
        zhText: quote.translation,
      });
      if (result.success && result.data) {
        const { saved } = result.data;
        setSavedSentences((previous) => {
          const next = new Set(previous);
          if (saved) next.add(key);
          else next.delete(key);
          return next;
        });
        toast.success(saved ? "已加入句子本" : "已取消收藏");
      } else {
        toast.error(result.message || "句子收藏失败，请重试");
      }
    } catch {
      toast.error("句子收藏失败，请重试");
    } finally {
      setSavingSentence(null);
    }
  }

  function renderSentence(
    quote: DeepDiveContent["shadowing"][number],
    note?: string,
    breakdown = false,
  ) {
    const source = quote.source;
    const key = source && sentenceKey(source, quote.text);
    const playing = !!key && audio.active?.key === key;
    const saved = !!key && (savedSentences?.has(key) ?? false);
    const playLabel = !source
      ? "暂无可定位的原声"
      : playing
        ? "停止播放原声"
        : "播放本句原声";
    const saveLabel = !source
      ? "暂无可收藏的原声区间"
      : saved
        ? "取消收藏本句"
        : "收藏本句";
    return (
      <div
        className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-1.5 rounded-xl bg-ink-50 px-2 py-3 sm:gap-x-2 sm:px-3 dark:bg-ink-950/40 ${breakdown ? "border-l-4 border-l-primary-400 dark:border-l-primary-600" : ""}`}
      >
        <button
          type="button"
          className={`${actionClass} disabled:opacity-40`}
          title={playLabel}
          aria-label={playLabel}
          disabled={!source}
          onClick={() => {
            if (source && key) void audio.playOriginal(key, source);
          }}
        >
          {playing ? (
            audio.active?.loading ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Pause size={17} />
            )
          ) : (
            <Headphones size={17} />
          )}
        </button>
        <div className="min-w-0 pt-1.5">
          <p
            lang="en"
            className={`break-words text-sm leading-relaxed text-ink-900 dark:text-ink-100 ${breakdown ? "font-semibold" : "font-medium"}`}
          >
            {quote.text
              .split(/([A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*)/g)
              .map((part, i) =>
                i % 2 === 1 ? (
                  <button
                    key={i}
                    type="button"
                    aria-label={`查词 ${part}`}
                    className="inline cursor-pointer rounded-sm text-inherit hover:bg-primary-100 hover:text-primary-800 focus-visible:bg-primary-100 focus-visible:outline-primary-500 dark:hover:bg-primary-900/60 dark:hover:text-primary-200 dark:focus-visible:bg-primary-900/60"
                    onClick={() =>
                      openLookup({
                        word: part,
                        contextSentence: quote.text,
                        translation: quote.translation,
                        timestamp: source?.startTime,
                      })
                    }
                  >
                    {part}
                  </button>
                ) : (
                  part
                ),
              )}
          </p>
          <p
            lang="zh-CN"
            className="mt-1.5 text-sm leading-relaxed text-ink-800 dark:text-ink-200"
          >
            <span className="mr-2 text-xs font-semibold text-primary-700 dark:text-primary-300">
              译文
            </span>
            {quote.translation || "暂无中文译文"}
          </p>
          {note && (
            <p
              className={`mt-3 border-t border-ink-200 pt-2.5 leading-relaxed text-ink-500 dark:border-ink-800 dark:text-ink-400 ${breakdown ? "text-sm" : "text-xs"}`}
            >
              <span className="mr-2 font-semibold">
                {breakdown ? "结构拆解" : "跟读提示"}
              </span>
              {note}
            </p>
          )}
        </div>
        <button
          type="button"
          className={`${actionClass} disabled:opacity-40`}
          title={saveLabel}
          aria-label={saveLabel}
          aria-pressed={saved}
          disabled={!source || savedSentences == null || savingSentence != null}
          onClick={() => void saveSentence(quote)}
        >
          {key && savingSentence === key ? (
            <Loader2 size={17} className="animate-spin" />
          ) : (
            <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
          )}
        </button>
      </div>
    );
  }

  return (
    <>
      {(activeFilter === "all" || activeFilter === "vocabulary") &&
        content.vocabulary.length > 0 && (
          <div>
            <h3 className={sectionTitleClass}>难点词汇预扫</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {content.vocabulary.map((item, i) => {
                const word = wordKey(item.word);
                const saved = savedWords.has(word);
                const saveLabel = saved
                  ? `查看 ${item.word}（已收藏）`
                  : `查词并收藏 ${item.word}`;
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-ink-100 bg-ink-50 p-4 dark:border-ink-800 dark:bg-ink-950/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-1">
                        <span
                          lang="en"
                          className="min-w-0 break-words font-bold text-primary-700 dark:text-primary-300"
                        >
                          {item.word}
                        </span>
                        {item.phonetic && (
                          <span className="break-all font-mono text-xs text-ink-500 dark:text-ink-400">
                            {item.phonetic}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center justify-end gap-0.5">
                        {(["UK", "US"] as const).map((accent) => {
                          const playKey = `word-${word}-${accent}`;
                          const playing = audio.active?.key === playKey;
                          const label = `${playing ? "停止" : "播放"}${accent === "UK" ? "英音" : "美音"}`;
                          return (
                            <button
                              key={accent}
                              type="button"
                              title={label}
                              aria-label={`${label} · ${item.word}`}
                              className={`${actionClass} ${playing ? "bg-primary-100 dark:bg-primary-900/50" : ""}`}
                              onClick={() =>
                                void audio.pronounce(playKey, item.word, accent)
                              }
                            >
                              {playing ? (
                                audio.active?.loading ? (
                                  <Loader2 size={14} className="animate-spin" />
                                ) : (
                                  <Pause size={14} />
                                )
                              ) : (
                                <Volume2 size={14} />
                              )}
                              <span className="text-[10px] font-semibold">
                                {accent === "UK" ? "英" : "美"}
                              </span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          title={saveLabel}
                          aria-label={saveLabel}
                          aria-haspopup="dialog"
                          className={actionClass}
                          onClick={() => openLookup({ word: item.word }, true)}
                        >
                          <Bookmark
                            size={17}
                            fill={saved ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-700 dark:text-ink-300">
                      {item.meaning}
                    </p>
                    {item.reason && (
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
                        {item.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {(activeFilter === "all" || activeFilter === "sentences") &&
        content.sentences.length > 0 && (
          <div>
            <h3 className={sectionTitleClass}>长难句拆解</h3>
            <div className="space-y-3">
              {content.sentences.map((quote, i) => (
                <div key={i}>{renderSentence(quote, quote.analysis, true)}</div>
              ))}
            </div>
          </div>
        )}

      {(activeFilter === "all" || activeFilter === "shadowing") &&
        content.shadowing.length > 0 && (
          <div>
            <h3 className={sectionTitleClass}>本集跟读句推荐</h3>
            <div className="space-y-2.5">
              {content.shadowing.map((quote, i) => (
                <div key={i}>{renderSentence(quote, quote.reason)}</div>
              ))}
            </div>
          </div>
        )}

      {lookup && (
        <VocabularyModal
          isModalOpen
          setIsModalOpen={(isOpen) => {
            if (!isOpen) setLookup(null);
          }}
          selectedWord={lookup.context.word}
          dictData={dictData}
          isLoadingDefinition={isLookingUp}
          isSaving={isLookingUp || savingWord != null}
          isSaved={savedWords.has(wordKey(lookup.context.word))}
          canSave={canSaveLookup}
          episodeTitle={episodeTitle}
          onSave={() => void saveLookup()}
        />
      )}
    </>
  );
}
