/**
 * Порт «Распознавание речи» (ADR-0019, C-28): что человек сказал — текстом.
 * Реализации меняются: Apple (встроено в Safari), Google Speech-to-Text (свой ключ),
 * Whisper в телефоне. Модули знают только этот интерфейс.
 */

export interface AsrResult {
  /** Самый вероятный вариант. */
  text: string;
  /** Все варианты распознавания, первый — самый вероятный. */
  alternatives: string[];
  /** Разбивка времени, мс: когда начал говорить, сколько говорил, сколько распознавал. */
  timing?: { onsetMs?: number; speechMs?: number; recognizeMs: number };
}

export interface Asr {
  /** Каким движком: для экрана проверки. */
  readonly engine: string;
  isAvailable(): boolean;
  /** Вызывать из нажатия. `null` — ничего не услышал. Ошибка — с понятным текстом. */
  listen(opts: {
    lang: string;
    timeoutMs?: number;
    /** Ожидаемая фраза: движок может учесть её как подсказку (Google). */
    hint?: string | undefined;
    /** Порог громкости начала речи (ползунок «Чувствительность»); нет — авто. */
    limit?: number | undefined;
  }): Promise<AsrResult | null>;
  /** Подготовка заранее (скачать модель); progress — 0…1. */
  prepare?(progress: (p: number) => void): Promise<void>;
  cancel(): void;
  /** Громкость микрофона сейчас (0…1) — для полоски, пока идёт запись. */
  level?(): number;
}
