import { langMatches, type SpeakOptions, type Speech, type Voice } from '@ports/speech';

/**
 * Выбор голоса озвучки (ADR-0009). Чистые функции + обёртка над Speech:
 * модуль просто говорит «произнеси», а голос, скорость и откат без сети решает ядро.
 */

/** Игрушечные голоса Apple — по идентификатору: имена iOS переводит на язык системы. */
export function isToyVoice(v: Voice): boolean {
  const id = v.id.toLowerCase();
  return id.includes('speech.synthesis.voice') || id.includes('eloquence');
}

/** Список хороших голосов по порядку (ADR-0009, п. 1.2). Новые устройства — правка здесь + тест. */
const GOOD: readonly ((v: Voice) => boolean)[] = [
  // Скачанные «улучшенные»/«премиум» голоса Apple (Настройки → Устный контент → Голоса).
  // v0.1.2: раньше их отсекал этот список — Эван (улучшенный) не появлялся в настройках.
  (v) => /\.(premium|enhanced)\./i.test(v.id) || /(premium|enhanced|улучш)/i.test(v.name),
  (v) => /online \(natural\)/i.test(v.name),
  (v) => /(daniel|samantha)/i.test(v.name) || /(daniel|samantha)/i.test(v.id),
  (v) => /microsoft (david|zira|mark)/i.test(v.name),
  (v) => /^google/i.test(v.name),
];

function goodRank(v: Voice): number {
  if (isToyVoice(v)) return -1;
  const i = GOOD.findIndex((test) => test(v));
  return i < 0 ? GOOD.length : i;
}

/** Английские голоса без игрушечных: хорошие первыми (для настроек — только они). */
export function usableVoices(all: readonly Voice[]): Voice[] {
  const seen = new Set<string>();
  return all
    .filter((v) => langMatches(v.lang, 'en') && !isToyVoice(v))
    .filter((v) => !seen.has(v.id) && seen.add(v.id))
    .map((v, i) => ({ v, i, r: goodRank(v) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.v);
}

/** Только голоса из списка хороших — их показывают в настройках (ADR-0009, «Последствия»). */
export function goodVoices(all: readonly Voice[]): Voice[] {
  // iPhone отдаёт один голос дважды (Дэниэл, Саманта) — в списке оставляем по одному.
  const seen = new Set<string>();
  return usableVoices(all)
    .filter((v) => goodRank(v) < GOOD.length)
    .filter((v) => {
      const key = `${v.name}|${v.lang}`;
      return !seen.has(key) && !!seen.add(key);
    });
}

/** Выбранный пользователем голос, если есть на устройстве; иначе лучший; иначе null. */
export function pickVoice(all: readonly Voice[], preferredId?: string): Voice | null {
  const usable = usableVoices(all);
  return usable.find((v) => v.id === preferredId) ?? usable[0] ?? null;
}

/** Лучший голос без интернета — для отката. */
export function pickOfflineVoice(all: readonly Voice[]): Voice | null {
  return usableVoices(all).find((v) => v.offline) ?? null;
}

export const MIN_RATE = 0.8;
export const MAX_RATE = 1.2;

/** Скорость только 0.8–1.2: на iOS rate нелинейный (ADR-0009, п. 4). */
export const clampRate = (rate = 1) => Math.min(MAX_RATE, Math.max(MIN_RATE, rate));

/** Почему озвучки нет: нет английских голосов вообще или нет голосов без интернета. */
export class NoVoiceError extends Error {
  override name = 'NoVoiceError';
  readonly reason: 'no-english' | 'no-offline';
  constructor(reason: 'no-english' | 'no-offline') {
    super(
      reason === 'no-english' ? 'Нет английских голосов' : 'Нет английских голосов без интернета',
    );
    this.reason = reason;
  }
}

/**
 * Озвучка с выбором голоса (ADR-0009). Интерфейс Speech не меняется: модуль вызывает
 * speak(text, { lang: 'en' }). Голос выбранный → лучший; не получилось (нет сети) — лучший офлайн.
 */
export function voicedSpeech(
  speech: Speech,
  preferredId: () => Promise<string | undefined>,
): Speech {
  // Голоса и выбранный голос держим в памяти, чтобы speak() не ждал перед озвучкой:
  // на iPhone любое ожидание между нажатием и озвучкой = тишина (v0.1.1).
  let voices: Voice[] | null = null;
  let preferred: string | undefined;
  const refresh = async () => {
    preferred = await preferredId();
    voices = await speech.voices('en');
  };
  let ready = refresh();
  ready.catch(() => {});

  function start(text: string, opts: SpeakOptions, all: readonly Voice[]): Promise<void> {
    const voice = pickVoice(all, opts.voiceId ?? preferred);
    if (!voice) return Promise.reject(new NoVoiceError('no-english'));
    const base = { lang: voice.lang, rate: clampRate(opts.rate) };
    return speech.speak(text, { ...base, voiceId: voice.id }).catch((e: unknown) => {
      const offline = pickOfflineVoice(all);
      if (!offline) throw new NoVoiceError('no-offline');
      if (offline.id === voice.id) throw e;
      return speech.speak(text, { ...base, lang: offline.lang, voiceId: offline.id });
    });
  }

  return {
    isAvailable: () => speech.isAvailable(),
    voices: (lang) => speech.voices(lang),
    cancel: () => speech.cancel(),
    speak(text: string, opts: SpeakOptions) {
      const all = voices;
      // Выбор голоса в настройках подхватится со следующей фразы.
      ready = refresh();
      ready.catch(() => {});
      if (all) return start(text, opts, all);
      return ready.then(() => start(text, opts, voices ?? []));
    },
  };
}
