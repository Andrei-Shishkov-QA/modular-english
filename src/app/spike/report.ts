import type { Voice } from '@ports/speech';

/** Одна попытка произнести фразу на странице спайка. */
export interface Attempt {
  voiceName: string;
  rate: number;
  online: boolean;
  ok: boolean;
  /** Сколько длилось от нажатия до конца фразы. */
  ms: number;
  error?: string;
}

export interface Environment {
  userAgent: string;
  online: boolean;
  standalone: boolean;
}

export const SPIKE_LANGS = ['en-US', 'en-GB'] as const;

/** Голоса нужных языков: сначала en-US, потом en-GB, внутри — по имени. */
export function pickSpikeVoices(voices: Voice[]): Voice[] {
  const rank = (v: Voice) => SPIKE_LANGS.findIndex((l) => l.toLowerCase() === v.lang.toLowerCase());
  return voices
    .filter((v) => rank(v) >= 0)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function summarize(voices: Voice[]) {
  const picked = pickSpikeVoices(voices);
  return {
    allEnglish: voices.length,
    us: picked.filter((v) => v.lang.toLowerCase() === 'en-us').length,
    gb: picked.filter((v) => v.lang.toLowerCase() === 'en-gb').length,
    offline: picked.filter((v) => v.offline).length,
  };
}

/** Текстовый отчёт, который Андрей присылает после проверки на устройстве. */
export function buildReport(env: Environment, voices: Voice[], attempts: Attempt[]): string {
  const s = summarize(voices);
  const lines = [
    'Спайк TTS — отчёт',
    `Браузер: ${env.userAgent}`,
    `Сеть: ${env.online ? 'онлайн' : 'офлайн'}; запуск: ${env.standalone ? 'с экрана «Домой» / как приложение' : 'вкладка браузера'}`,
    `Английских голосов: ${s.allEnglish}; en-US: ${s.us}; en-GB: ${s.gb}; из них офлайн: ${s.offline}`,
    '',
    'Голоса en-US / en-GB:',
    ...pickSpikeVoices(voices).map(
      (v) =>
        `- ${v.name} (${v.lang})${v.offline ? ' — офлайн' : ' — нужен интернет'}${v.isDefault ? ', по умолчанию' : ''}`,
    ),
    '',
    'Попытки:',
    ...(attempts.length === 0
      ? ['- нет']
      : attempts.map(
          (a) =>
            `- ${a.voiceName}, скорость ${a.rate}, ${a.online ? 'онлайн' : 'офлайн'}: ${a.ok ? 'ок' : `ошибка (${a.error ?? '?'})`}, ${Math.round(a.ms)} мс`,
        )),
  ];
  return lines.join('\n');
}
