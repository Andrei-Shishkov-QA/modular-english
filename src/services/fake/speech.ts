import { langMatches, type SpeakOptions, type Speech, type Voice } from '@ports/speech';

/** Поддельная озвучка для тестов: ничего не произносит, а записывает, что «сказано». */
export interface FakeSpeech extends Speech {
  readonly spoken: ReadonlyArray<{ text: string; opts: SpeakOptions }>;
}

export function createFakeSpeech(voiceList: Voice[] = []): FakeSpeech {
  const spoken: { text: string; opts: SpeakOptions }[] = [];
  return {
    spoken,
    isAvailable: () => true,
    voices: (lang) => Promise.resolve(voiceList.filter((v) => langMatches(v.lang, lang))),
    speak(text, opts) {
      spoken.push({ text, opts });
      return Promise.resolve();
    },
    cancel() {},
  };
}
