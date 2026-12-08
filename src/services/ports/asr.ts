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
}

export interface Asr {
  /** Каким движком: для экрана проверки. */
  readonly engine: string;
  isAvailable(): boolean;
  /** Вызывать из нажатия. `null` — ничего не услышал. Ошибка — с понятным текстом. */
  listen(opts: { lang: string; timeoutMs?: number }): Promise<AsrResult | null>;
  cancel(): void;
}
