import type { Speech } from '@ports/speech';
import { createWebSpeech } from '@services/web/speech';

/**
 * Точка выбора реализаций сервисов (ADR-0005). Сейчас — браузер (web),
 * потом здесь же появится ветка для нативной оболочки (Capacitor).
 * На шаге 2 подключена только озвучка; остальные сервисы — шаг 3.
 */
export interface Platform {
  /** Необязательный сервис: может отсутствовать (правило 6). */
  speech: Speech | undefined;
}

export function createPlatform(): Platform {
  const speech = createWebSpeech();
  return { speech: speech.isAvailable() ? speech : undefined };
}
