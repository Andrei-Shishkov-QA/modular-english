import { langMatches, type SpeakOptions, type Speech, type Voice } from '@ports/speech';

/** Часть браузерного speechSynthesis, которая нам нужна. Отдельный тип — чтобы подменять в тестах. */
export interface SynthLike {
  getVoices(): SpeechSynthesisVoice[];
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
  readonly speaking?: boolean;
  readonly pending?: boolean;
  addEventListener(type: 'voiceschanged', cb: () => void): void;
  removeEventListener(type: 'voiceschanged', cb: () => void): void;
}

export type UtteranceFactory = (text: string) => SpeechSynthesisUtterance;

interface Deps {
  synth: SynthLike | undefined;
  makeUtterance: UtteranceFactory;
  /** Сколько ждать появления голосов: в Chrome и Safari список приходит не сразу. */
  voicesTimeoutMs?: number;
  /** Где ловить первое касание для разблокировки озвучки на iOS (в тестах — подмена). */
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener'> | undefined;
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
  // Голоса держим в памяти: тогда speak() зовёт synth.speak сразу, в том же нажатии.
  // iPhone молчит, если между нажатием и speak() было ожидание (ADR-0009, v0.1.1).
  let cache: SpeechSynthesisVoice[] = synth?.getVoices() ?? [];
  synth?.addEventListener('voiceschanged', () => {
    cache = synth.getVoices();
  });
  unlockOnFirstTouch(synth, makeUtterance, deps?.doc);

  function loadVoices(): Promise<SpeechSynthesisVoice[]> {
    if (!synth) return Promise.resolve([]);
    const now = synth.getVoices();
    if (now.length > 0) return Promise.resolve((cache = now));
    return new Promise((resolve) => {
      const done = () => {
        synth.removeEventListener('voiceschanged', done);
        clearTimeout(timer);
        resolve((cache = synth.getVoices()));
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

    /** Без await до synth.speak: иначе iOS считает вызов «не по нажатию» и молчит. */
    speak(text, opts: SpeakOptions) {
      if (!synth) return Promise.reject(new Error('Озвучка недоступна в этом браузере'));
      const u = makeUtterance(text);
      u.lang = opts.lang;
      u.rate = opts.rate ?? 1;
      const voice = cache.find((v) => v.voiceURI === opts.voiceId);
      if (voice) u.voice = voice;
      const done = new Promise<void>((resolve, reject) => {
        u.onend = () => resolve();
        u.onerror = (e) => {
          // Прерывание нашей же новой фразой или cancel() — не ошибка.
          if (e.error === 'interrupted' || e.error === 'canceled') resolve();
          else reject(new Error(`Ошибка озвучки: ${e.error}`));
        };
      });
      // Сбрасываем очередь только если что-то звучит: cancel() прямо перед speak()
      // на iOS иногда съедает новую фразу.
      if (synth.speaking || synth.pending) synth.cancel();
      synth.speak(u);
      return done;
    },

    cancel() {
      synth?.cancel();
    },
  };
}

/**
 * iOS разрешает озвучку только после первого нажатия пользователя. При первом касании
 * экрана произносим пустую фразу без звука — дальше озвучка работает и из кода.
 */
function unlockOnFirstTouch(
  synth: SynthLike | undefined,
  makeUtterance: UtteranceFactory,
  doc: Pick<Document, 'addEventListener' | 'removeEventListener'> | undefined = globalThis.document,
): void {
  if (!synth || !doc) return;
  const unlock = () => {
    doc.removeEventListener('touchend', unlock, true);
    doc.removeEventListener('click', unlock, true);
    const u = makeUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  };
  doc.addEventListener('touchend', unlock, true);
  doc.addEventListener('click', unlock, true);
}
