/**
 * Порт «Распознавание речи» (ADR-0019, C-28): что человек сказал — текстом.
 * Реализации: Google Speech-to-Text (свой ключ) — основная, Apple (Web Speech) — запасная
 * (ADR-0020). Модули знают только этот интерфейс.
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
    /**
     * Подсказки движку (Google): ожидаемые слова. В заданиях — только слова-«начинка»
     * (logs, ticket), не грамматика: иначе «she need» он мог бы «исправить» на «she needs».
     */
    hints?: readonly string[] | undefined;
    /** Порог громкости начала речи (ползунок «Чувствительность»); нет — авто. */
    limit?: number | undefined;
  }): Promise<AsrResult | null>;
  /** Подготовка заранее (скачать модель); progress — 0…1. */
  prepare?(progress: (p: number) => void): Promise<void>;
  cancel(): void;
  /** Готов ли к работе с текущими настройками (выбран, есть ключ). Нет метода — готов. */
  ready?(): Promise<boolean>;
  /** Громкость микрофона сейчас (0…1) — для полоски, пока идёт запись. */
  level?(): number;
}
