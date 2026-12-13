import type { SpeakOptions, Speech } from '@ports/speech';
import { audioKey } from '@shared/audio-key';

/**
 * Озвучка только записанным голосом Google (ADR-0018, ADR-0025). Фразы курса озвучены при
 * сборке и лежат на сайте: audio/<голос>/<ключ>.mp3, список — manifest.json.
 * Голоса телефона нет совсем (решение Андрея 2026-12-13): нет записи — ошибка с причиной,
 * экран говорит, в чём дело. Скорость — настройка устройства (ползунок), множитель к rate.
 * Звук запускается прямо из нажатия: на iPhone иначе он не играет.
 */

export const RECORDED_VOICE = 'en-US-Neural2-F';

/** Почему не прозвучало: нет сети / записи нет в курсе / браузер не дал играть. */
export type SilentReason = 'offline' | 'missing' | 'blocked';

export class SilentError extends Error {
  readonly reason: SilentReason;
  constructor(reason: SilentReason) {
    super(`Запись не сыграла: ${reason}`);
    this.reason = reason;
  }
}

interface AudioLike {
  src: string;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

export interface RecordedDeps {
  baseUrl: string;
  voice?: string;
  makeAudio?: () => AudioLike;
  loadManifest?: (url: string) => Promise<string[]>;
  online?: () => boolean;
}

export interface RecordedSpeech extends Speech {
  ready: Promise<number>;
  /** Скорость речи (0.5–1.2), из настроек устройства. */
  setRate(rate: number): void;
}

const fetchManifest = async (url: string): Promise<string[]> => {
  const r = await fetch(url);
  if (!r.ok) return [];
  const data: unknown = await r.json();
  return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [];
};

export const clampSpeed = (r: number) => Math.min(1.2, Math.max(0.5, r));

export function createRecordedSpeech(deps: RecordedDeps): RecordedSpeech {
  const dir = `${deps.baseUrl}audio/${deps.voice ?? RECORDED_VOICE}/`;
  const makeAudio = deps.makeAudio ?? (() => new Audio() as unknown as AudioLike);
  const online = deps.online ?? (() => navigator.onLine);
  let keys: Set<string> | null = null;
  let speed = 1;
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
    setRate: (r) => (speed = clampSpeed(r)),
    isAvailable: () => true,
    voices: () => Promise.resolve([]),
    speak(text: string, opts: SpeakOptions): Promise<void> {
      stop();
      const key = audioKey(text);
      if (!opts.lang.toLowerCase().startsWith('en')) {
        return Promise.reject(new SilentError('missing'));
      }
      // Список скачан и записи в нём нет — значит, её нет в курсе. Список не скачан
      // (нет сети при первом запуске) — всё равно пробуем: запись может быть в кэше.
      if (keys && keys.size > 0 && !keys.has(key)) {
        return Promise.reject(new SilentError('missing'));
      }
      const a = makeAudio();
      current = a;
      a.src = `${dir}${key}.mp3`;
      a.playbackRate = (opts.rate ?? 1) * speed;
      return new Promise<void>((resolve, reject) => {
        a.onended = () => resolve();
        a.onerror = () => reject(new SilentError(online() ? 'missing' : 'offline'));
        a.play().catch(() => reject(new SilentError(online() ? 'blocked' : 'offline')));
      }).finally(() => {
        if (current === a) current = null;
      });
    },
    cancel: stop,
  };
}
