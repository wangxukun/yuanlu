import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getEpisodeAudioUrl } from "@/lib/client/episode-audio";
import { usePlayerStore } from "@/store/player-store";
import type { DeepDiveSentenceSource } from "@/core/episode/deep-dive-subtitles";

type Clip = Pick<DeepDiveSentenceSource, "startTime" | "endTime">;
type Accent = "UK" | "US";

export function pronunciationUrl(word: string, accent: Accent) {
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=${accent === "UK" ? 1 : 2}`;
}

export function useDeepDiveAudio(episodeid: string, audioUrl?: string) {
  const [active, setActive] = useState<{
    key: string;
    loading: boolean;
  } | null>(null);
  const session = useRef<{ key: string; dispose?: () => void } | null>(null);

  const stop = useCallback(() => {
    const previous = session.current;
    session.current = null;
    previous?.dispose?.();
    setActive(null);
  }, []);

  useEffect(() => {
    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (state.isPlaying && !previous.isPlaying && session.current) stop();
    });
    return () => {
      unsubscribe();
      session.current?.dispose?.();
      session.current = null;
    };
  }, [stop]);

  async function play(
    key: string,
    getUrl: () => string | Promise<string | null>,
    clip?: Clip,
    pronunciation?: { word: string; accent: Accent },
  ) {
    const wasActive = session.current?.key === key;
    stop();
    if (wasActive) return;

    usePlayerStore.getState().pause();
    const current: NonNullable<typeof session.current> = { key };
    session.current = current;
    setActive({ key, loading: true });

    function failed() {
      if (session.current !== current) return;
      toast.error(clip ? "原声播放失败，请重试" : "暂时无法播放该发音");
      stop();
    }

    try {
      const result = getUrl();
      const url = typeof result === "string" ? result : await result;
      if (session.current !== current) return;
      if (!url) throw new Error("Missing audio URL");

      const audio = new Audio(url);
      let frame = 0;
      current.dispose = () => {
        cancelAnimationFrame(frame);
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      };
      const end = () => {
        if (session.current === current) stop();
      };
      if (clip) {
        audio.currentTime = clip.startTime;
        const checkEnd = () => {
          if (audio.currentTime >= clip.endTime) end();
        };
        const trackEnd = () => {
          checkEnd();
          if (session.current === current)
            frame = requestAnimationFrame(trackEnd);
        };
        audio.addEventListener("timeupdate", checkEnd);
        frame = requestAnimationFrame(trackEnd);
      }
      audio.addEventListener("ended", end);
      await audio.play();
      if (session.current !== current) return;
      audio.addEventListener("error", failed, { once: true });
      setActive({ key, loading: false });
    } catch {
      if (session.current !== current) return;
      current.dispose?.();
      if (!pronunciation || !("speechSynthesis" in window)) {
        failed();
        return;
      }

      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(pronunciation.word);
      utterance.lang = pronunciation.accent === "UK" ? "en-GB" : "en-US";
      const voice = synth
        .getVoices()
        .find((voice) => voice.lang === utterance.lang);
      if (voice) utterance.voice = voice;
      utterance.onend = () => {
        if (session.current === current) stop();
      };
      utterance.onerror = failed;
      current.dispose = () => synth.cancel();
      setActive({ key, loading: false });
      synth.speak(utterance);
    }
  }

  return {
    active,
    stop,
    playOriginal: (key: string, clip: Clip) =>
      play(key, () => audioUrl || getEpisodeAudioUrl(episodeid), clip),
    pronounce: (key: string, word: string, accent: Accent) =>
      play(key, () => pronunciationUrl(word, accent), undefined, {
        word,
        accent,
      }),
  };
}
