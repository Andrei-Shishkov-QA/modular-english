import type { SpeakOptions, Speech } from '@ports/speech';
import { audioKey } from '@shared/audio-key';

/**
 * Озвучка заранее записанным голосом (ADR-0018). Фразы курса озвучены при сборке
 * нейроголосом Google и лежат на сайте: audio/<голос>/<ключ>.mp3, список — manifest.json.
 * Есть запись — играем её; нет (свои слова из DuoCards, список ещё не скачан) — голос телефона.
 * Звук запускается прямо из нажатия: на iPhone иначе он не играет.
 */

export const RECORDED_VOICE = 'en-US-Neural2-F';

interface AudioLike {
  src: string;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

export interface RecordedDeps {
  base: Speech;
  baseUrl: string;
  voice?: string;
  makeAudio?: () => AudioLike;
  loadManifest?: (url: string) => Promise<string[]>;
}

const fetchManifest = async (url: string): Promise<string[]> => {
  const r = await fetch(url);
  if (!r.ok) return [];
  const data: unknown = await r.json();
  return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
};

export function createRecordedSpeech(deps: RecordedDeps): Speech & { ready: Promise<number> } {
  const { base } = deps;
  const dir = `${deps.baseUrl}audio/${deps.voice ?? RECORDED_VOICE}/`;
  const makeAudio = deps.makeAudio ?? (() => new Audio() as unknown as AudioLike);
  let keys = new Set<string>();
  const ready = (deps.loadManifest ?? fetchManifest)(`${dir}manifest.json`)
    .then((list) => {
      keys = new Set(list);
      return keys.size;
    })
    .catch(() => 0);
  let current: AudioLike | null = null;

  const stop = () => {
    current?.pause();
    current = null;
  };

  return {
    ready,
    isAvailable: () => true,
    voices: (lang) => (base.isAvailable() ? base.voices(lang) : Promise.resolve([])),
    speak(text: string, opts: SpeakOptions): Promise<void> {
      const key = audioKey(text);
      if (!opts.lang.toLowerCase().startsWith('en') || !keys.has(key)) {
        stop();
        return base.speak(text, opts);
      }
      stop();
      base.cancel();
      const a = makeAudio();
      current = a;
      a.src = `${dir}${key}.mp3`;
      a.playbackRate = opts.rate ?? 1;
      return new Promise<void>((resolve, reject) => {
        a.onended = () => resolve();
        a.onerror = () => reject(new Error('Запись не загрузилась'));
        a.play().catch(reject);
      }).finally(() => {
        if (current === a) current = null;
      });
    },
    cancel() {
      stop();
      base.cancel();
    },
  };
}
