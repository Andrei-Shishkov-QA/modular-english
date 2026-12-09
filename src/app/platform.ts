import type { Clock } from '@ports/clock';
import type { Files } from '@ports/files';
import type { Asr } from '@ports/asr';
import type { Mic } from '@ports/mic';
import type { Network } from '@ports/network';
import type { Random } from '@ports/random';
import type { Speech } from '@ports/speech';
import type { Storage } from '@ports/storage';
import { createWebClock } from '@services/web/clock';
import { createWebFiles } from '@services/web/files';
import { createAppleAsr } from '@services/web/asr-apple';
import { createGoogleAsr } from '@services/web/asr-google';
import { createRecorder } from '@services/web/utterance';
import { createWebMic } from '@services/web/mic';
import { createWebNetwork } from '@services/web/network';
import { createWebRandom } from '@services/web/random';
import { createRecordedSpeech } from '@services/web/recorded-speech';
import { createWebSpeech } from '@services/web/speech';
import { createWebStorage } from '@services/web/storage';

/**
 * Точка выбора реализаций сервисов (ADR-0005). Сейчас — браузер (web),
 * потом здесь же появится ветка для нативной оболочки (Capacitor).
 * Вход (Auth) создаётся после запуска ядра — ему нужны настройки устройства (boot.ts).
 */
export interface Platform {
  storage: Storage;
  clock: Clock;
  random: Random;
  files: Files;
  network: Network;
  /** Необязательный сервис: может отсутствовать (правило 6). */
  speech: Speech | undefined;
  /** Необязательный: начало речи по громкости (C-91). */
  mic: Mic | undefined;
  /** Движки распознавания (ADR-0020): Google (ключ из настроек устройства) и Apple, если есть. */
  asrEngines: (getKey: () => Promise<string | undefined>) => { google: Asr; apple?: Asr };
}

export function createPlatform(): Platform {
  const speech = createWebSpeech();
  const mic = createWebMic();
  return {
    storage: createWebStorage(),
    clock: createWebClock(),
    random: createWebRandom(),
    files: createWebFiles(),
    network: createWebNetwork(),
    // Фразы курса — записанным нейроголосом, остальное — голосом телефона (ADR-0018).
    speech: createRecordedSpeech({ base: speech, baseUrl: import.meta.env.BASE_URL }),
    mic: mic.isAvailable() ? mic : undefined,
    asrEngines: (() => {
      // Один микрофон на все движки: iPhone спрашивает разрешение один раз.
      let engines: { google: Asr; apple?: Asr } | null = null;
      return (getKey: () => Promise<string | undefined>) => {
        if (engines) return engines;
        const apple = createAppleAsr();
        engines = {
          google: createGoogleAsr({ getKey, recorder: createRecorder() }),
          ...(apple.isAvailable() ? { apple } : {}),
        };
        return engines;
      };
    })(),
  };
}
