/**
 * Порт озвучки (TTS) — ADR-0005. Сервис необязательный: без него модуль
 * работает в упрощённом режиме (правило 6).
 */

export interface Voice {
  /** Постоянный идентификатор голоса на этом устройстве (voiceURI в браузере). */
  id: string;
  name: string;
  /** BCP-47: en-US, en-GB… */
  lang: string;
  /** Голос работает без интернета (в браузере — признак localService). */
  offline: boolean;
  /** Голос по умолчанию на устройстве. */
  isDefault: boolean;
}

export interface SpeakOptions {
  lang: string;
  voiceId?: string;
  /** Скорость: 1 — обычная, 0.5 — вдвое медленнее. */
  rate?: number;
}

export interface Speech {
  isAvailable(): boolean;
  /** Голоса для языка: 'en' — все английские, 'en-GB' — только британские. */
  voices(lang: string): Promise<Voice[]>;
  /** Завершается, когда фраза договорена; ошибка — если произнести не удалось. */
  speak(text: string, opts: SpeakOptions): Promise<void>;
  cancel(): void;
}

/** Совпадает ли язык голоса с запрошенным: 'en' подходит к 'en-US', 'en_GB' считается как 'en-GB'. */
export function langMatches(voiceLang: string, wanted: string): boolean {
  const v = voiceLang.replace('_', '-').toLowerCase();
  const w = wanted.replace('_', '-').toLowerCase();
  return v === w || v.startsWith(`${w}-`);
}
