import type { MergedSubtitleItem } from "@/lib/types";

export interface DeepDiveSentenceSource {
  subtitleId: number | null;
  startTime: number;
  endTime: number;
}

function tokens(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .match(/[a-z0-9]+(?:'[a-z0-9]+)*/g) ?? []
  );
}

/** Match against the transcript in order, including sentences that span cue boundaries. */
export function createDeepDiveSubtitleMatcher(subtitles: MergedSubtitleItem[]) {
  const transcript = subtitles.flatMap((cue) => {
    const cueTokens = tokens(cue.textEn ?? "");
    const words = (Array.isArray(cue.words) ? cue.words : []).flatMap((word) =>
      tokens(word.word ?? "").map((token) => ({ token, word })),
    );
    const hasWordTimings =
      words.length === cueTokens.length &&
      words.every((word, i) => word.token === cueTokens[i]);

    return cueTokens.map((token, i) => ({
      token,
      cue,
      first: i === 0,
      last: i === cueTokens.length - 1,
      word: hasWordTimings ? words[i].word : undefined,
    }));
  });

  return (text: string) => {
    const query = tokens(text);
    if (!query.length) return null;

    let best: {
      source: DeepDiveSentenceSource;
      translation?: string;
      score: number;
    } | null = null;
    for (let i = 0; i <= transcript.length - query.length; i++) {
      if (
        !query.every((token, offset) => transcript[i + offset].token === token)
      )
        continue;

      const first = transcript[i];
      const last = transcript[i + query.length - 1];
      const wholeCues = first.first && last.last;
      const singleCue = wholeCues && first.cue === last.cue;
      const startTime = first.first
        ? first.cue.start
        : (first.word?.start ?? first.cue.start);
      const endTime = last.last
        ? last.cue.end
        : (last.word?.end ?? last.cue.end);
      if (
        !(
          Number.isFinite(startTime) &&
          startTime >= 0 &&
          Number.isFinite(endTime) &&
          endTime > startTime
        )
      )
        continue;

      const score = singleCue ? 3 : wholeCues ? 2 : 1;
      if (best && best.score >= score) continue;

      const translations = wholeCues
        ? transcript
            .slice(i, i + query.length)
            .filter(({ first }) => first)
            .map(({ cue }) => cue.textCn?.trim())
        : [];
      best = {
        score,
        source: {
          subtitleId:
            singleCue && Number.isInteger(first.cue.id) ? first.cue.id : null,
          startTime,
          endTime,
        },
        translation:
          translations.length && translations.every(Boolean)
            ? translations.join(" ")
            : undefined,
      };
      if (singleCue) break;
    }

    return best && { source: best.source, translation: best.translation };
  };
}
