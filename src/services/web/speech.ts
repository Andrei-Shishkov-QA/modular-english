import { langMatches, type SpeakOptions, type Speech, type Voice } from '@ports/speech';

/** Часть браузерного speechSynthesis, которая нам нужна. Отдельный тип — чтобы подменять в тестах. */
export interface SynthLike {
  getVoices(): SpeechSynthesisVoice[];
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
  addEventListener(type: 'voiceschanged', cb: () => void): void;
  removeEventListener(type: 'voiceschanged', cb: () => void): void;
}

export type UtteranceFactory = (text: string) => SpeechSynthesisUtterance;

interface Deps {
  synth: SynthLike | undefined;
  makeUtterance: UtteranceFactory;
  /** Сколько ждать появления голосов: в Chrome и Safari список приходит не сразу. */
  voicesTimeoutMs?: number;
}

function toVoice(v: SpeechSynthesisVoice): Voice {
  return {
    id: v.voiceURI,
    name: v.name,
    lang: v.lang.replace('_', '-'),
    offline: v.localService,
    isDefault: v.default,
  };
}

export function createWebSpeech(deps?: Partial<Deps>): Speech {
  const synth = deps && 'synth' in deps ? deps.synth : globalThis.speechSynthesis;
  const makeUtterance =
    deps?.makeUtterance ?? ((text: string) => new SpeechSynthesisUtterance(text));
  const timeoutMs = deps?.voicesTimeoutMs ?? 1500;

  function loadVoices(): Promise<SpeechSynthesisVoice[]> {
    if (!synth) return Promise.resolve([]);
    const now = synth.getVoices();
    if (now.length > 0) return Promise.resolve(now);
    return new Promise((resolve) => {
      const done = () => {
        synth.removeEventListener('voiceschanged', done);
        clearTimeout(timer);
        resolve(synth.getVoices());
      };
      const timer = setTimeout(done, timeoutMs);
      synth.addEventListener('voiceschanged', done);
    });
  }

  return {
    isAvailable: () => synth !== undefined,

    async voices(lang) {
      const all = await loadVoices();
      return all.filter((v) => langMatches(v.lang, lang)).map(toVoice);
    },

    async speak(text, opts: SpeakOptions) {
      if (!synth) throw new Error('Озвучка недоступна в этом браузере');
      const all = await loadVoices();
      const u = makeUtterance(text);
      u.lang = opts.lang;
      u.rate = opts.rate ?? 1;
      const voice = all.find((v) => v.voiceURI === opts.voiceId);
      if (voice) u.voice = voice;
      // Chrome иногда «залипает» на предыдущей фразе — сбрасываем очередь перед новой.
      synth.cancel();
      await new Promise<void>((resolve, reject) => {
        u.onend = () => resolve();
        u.onerror = (e) => {
          // Прерывание нашей же новой фразой или cancel() — не ошибка.
          if (e.error === 'interrupted' || e.error === 'canceled') resolve();
          else reject(new Error(`Ошибка озвучки: ${e.error}`));
        };
        synth.speak(u);
      });
    },

    cancel() {
      synth?.cancel();
    },
  };
}
