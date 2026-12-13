import type { ModuleContext } from '@core/api';

/**
 * Озвучка — только записи Google (ADR-0025). Не прозвучало — работаем молча (правило 6)
 * и говорим, почему: нет сети, записи нет или браузер не дал играть.
 */
export function speaker(ctx: ModuleContext, onNoVoice: (why: string) => void) {
  let warned = false;
  return (text: string, slow = false) => {
    const speech = ctx.services.speech;
    if (!speech) return;
    speech.speak(text, { lang: 'en', ...(slow ? { rate: SLOW_RATE } : {}) }).catch((e: unknown) => {
      const reason = (e as { reason?: string }).reason;
      if (reason !== 'offline' && warned) return;
      warned = true;
      onNoVoice(SILENT_TEXT[reason ?? ''] ?? SILENT_TEXT['blocked'] ?? '');
    });
  };
}

const SILENT_TEXT: Record<string, string> = {
  offline: 'Нет связи с интернетом — эта фраза ещё не загружена.',
  missing: 'Для этой фразы нет записи голоса.',
  blocked: 'Звук не включился — нажмите ▶ ещё раз.',
};

/** Медленно — долгим нажатием на ▶ (скорость в целом — ползунок в «Настройках»). */
export const SLOW_RATE = 0.7;

export type Say = (text: string, slow?: boolean) => void;
