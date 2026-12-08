/**
 * Порт «Микрофон» (ADR-0005, ADR-0014 §6, C-91): только момент, когда человек начал
 * говорить — по громкости, без распознавания слов и без сети. Ничего не записывается.
 * Пока используется только на странице проверки (#/dev/mic).
 */

export type MicOpenResult =
  | { ok: true; session: MicSession }
  | { ok: false; reason: 'unsupported' | 'denied' | 'error'; message: string };

export interface MicSession {
  /**
   * Ждать начала речи. Результат — сколько мс прошло от вызова до первого звука голоса;
   * `null` — тишина до таймаута или ожидание отменено.
   */
  waitForSpeech(opts?: { timeoutMs?: number; limit?: number }): Promise<number | null>;
  /** Порог, который сейчас считается авто (по фону). */
  autoLimit(): number;
  /** Текущая громкость 0…1 — для полоски на экране. */
  level(): number;
  /** Уровень фонового шума: при открытии, затем — перед каждой фразой. */
  noiseFloor(): number;
  /** Последнее ожидание: самая громкая точка и порог — чтобы понять, почему «не услышал». */
  lastAttempt(): { peak: number; limit: number };
  cancel(): void;
  close(): void;
}

export interface Mic {
  isAvailable(): boolean;
  /** Вызывать по нажатию кнопки: на iPhone звук включается только из жеста пользователя. */
  open(): Promise<MicOpenResult>;
}
